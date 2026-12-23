#!/usr/bin/env node
// Post-edit check: a Claude Code PostToolUse hook on Edit, Write, MultiEdit and NotebookEdit.
// It checks the file Claude just edited and, when something is wrong, exits with code 2 so
// Claude Code shows the report to Claude straight away, instead of a review finding it later.
// The edit has already happened; this only reports.
//
// From /dev-workflow:new-project ({{PLUGIN_VERSION}}, {{DATE}}). Registered in
// .claude/settings.json; plain Node (18 or later), no dependencies, no shell.
//
// Two kinds of check:
// - Built in, for every file type: the file must be UTF-8 text (not UTF-16, no NUL bytes),
//   carry no merge-conflict markers, not hold an edit written with literal "\n" escapes in
//   place of line breaks, and a .json file must parse as strict JSON (comments and trailing
//   commas are accepted only in .jsonc files and the JSON-with-comments files in JSONC_NAMES).
// - This project's own fast checks, in CHECKS below: one command per file type, run on the
//   edited file only. Keep each under about two seconds; whole-project type checks and test
//   runs belong in CI, not here.
//
// Each CHECKS entry:
//   ext          file extensions it applies to, lower case, with the dot
//   run          the command as an argument array, run without a shell from the project's top
//                folder. "{file}" is the edited file's absolute path, "{dir}" its folder as
//                "./relative/path". The first item must be "node" (this Node) or a real
//                executable on PATH; on Windows never an npm .cmd shim such as npx, so run an
//                npm tool as ["node", "node_modules/<package>/<bin file>", ...], with the
//                script as the second item (no Node flags before it).
//   failOnOutput optional; true when the tool reports problems on stdout with exit code 0
//                (for example `gofmt -l`).
//   timeoutMs    optional; default 20000.
// A command that isn't installed (or a "node" script that isn't, such as before `npm ci`) is
// skipped without a report. A bare command name is looked up only in the absolute folders on
// PATH, never in the project folder.
const CHECKS = [
  // {{CHECKS}}
];

import { spawnSync } from "node:child_process";
import { accessSync, closeSync, constants, existsSync, fstatSync, openSync, readSync, realpathSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const MAX_BYTES = 2 * 1024 * 1024;
const MAX_REPORT = 4000;
const SKIP_DIRS = new Set([".git", "node_modules"]);
const CHECKS_BUDGET_MS = 45000; // All CHECKS together, inside the hook's 60-second timeout.

/** Text from a file or a tool, made safe to quote: no ANSI escapes or other control characters. */
export function clean(text) {
  return String(text)
    .replace(/\u001b\[[0-?]*[ -\/]*[@-~]/g, "")
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g, "");
}

/** clean() for text that must stay on one line, such as a file name or a command. */
export const cleanLine = (text) => clean(String(text).replace(/[\r\n]+/g, " "));

const quoted = (text) => clean(text).split("\n").map((line) => `    ${line}`).join("\n");

// Extensions read as text. A file with any other extension is checked only if it decodes as
// UTF-8; one that doesn't is taken for a binary file and left alone.
const TEXT_EXTS = new Set(
  (
    ".c .cc .cfg .cjs .conf .cpp .cs .css .csv .cts .env .go .gradle .h .hpp .html .ini .ipynb " +
    ".java .js .json .jsonc .jsx .kt .lua .md .mdx .mjs .mts .php .pl .ps1 .psm1 .py .r .rb .rs " +
    ".scss .sh .sql .svelte .svg .swift .toml .ts .tsx .txt .vue .webmanifest .xml .yaml .yml"
  ).split(" "),
);

// .json files whose readers accept comments and trailing commas (JSON with comments). Every
// other .json file must be strict JSON, as .claude/settings.json, .mcp.json and package.json
// must. tsconfig*.json, jsconfig*.json and files under .vscode/ or .devcontainer/ count too.
// Add this project's own, only after checking that the tool reading the file accepts comments.
const JSONC_NAMES = new Set(["devcontainer.json", ".devcontainer.json", ".eslintrc.json"]);
const JSON_EXTS = new Set([".json", ".jsonc", ".ipynb", ".webmanifest"]);

/** True when the JSON file (its path inside the project) may hold comments and trailing commas. */
export function allowsComments(filePath) {
  const base = path.basename(filePath).toLowerCase();
  if (path.extname(base) === ".jsonc" || JSONC_NAMES.has(base)) return true;
  if (/^(tsconfig|jsconfig)([.-].*)?\.json$/.test(base)) return true;
  const parts = path.dirname(filePath).split(/[\\/]/).map((part) => part.toLowerCase());
  return base.endsWith(".json") && (parts.includes(".vscode") || parts.includes(".devcontainer"));
}

/** The edited text Claude sent, for the escaped-newline check. */
export function editedTexts(toolInput) {
  if (!toolInput || typeof toolInput !== "object") return [];
  const texts = [];
  for (const key of ["content", "new_string", "new_source"]) {
    if (typeof toolInput[key] === "string") texts.push(toolInput[key]);
  }
  if (Array.isArray(toolInput.edits)) {
    for (const edit of toolInput.edits) {
      if (edit && typeof edit.new_string === "string") texts.push(edit.new_string);
    }
  }
  return texts;
}

/**
 * True when a piece of text looks like several lines written with literal "\n" escapes: no
 * real line break, at least three escapes, and at least two of them followed by what usually
 * starts a line (indentation, a list or heading mark, a closing bracket, another escape or the
 * end). A one-line string such as "a\nb" in code does not match.
 */
export function looksEscaped(text) {
  if (text.includes("\n")) return false;
  const escapes = text.match(/\\n/g);
  if (!escapes || escapes.length < 3) return false;
  const lineLike = text.match(/\\n(?=[ \t]|\\n|[-*#>|}\])]|$)/g);
  return Boolean(lineLike && lineLike.length >= 2);
}

/** Removes // and /* *\/ comments and trailing commas outside strings, for JSON with comments. */
export function stripJsonComments(text) {
  let out = "";
  let i = 0;
  let inString = false;
  while (i < text.length) {
    const c = text[i];
    const next = text[i + 1];
    if (inString) {
      out += c;
      if (c === "\\") {
        out += next ?? "";
        i += 2;
        continue;
      }
      if (c === '"') inString = false;
      i += 1;
    } else if (c === '"') {
      inString = true;
      out += c;
      i += 1;
    } else if (c === "/" && next === "/") {
      while (i < text.length && text[i] !== "\n") i += 1;
    } else if (c === "/" && next === "*") {
      const end = text.indexOf("*/", i + 2);
      i = end === -1 ? text.length : end + 2;
    } else if (c === ",") {
      // Drop a trailing comma: one followed only by whitespace or comments before } or ].
      let j = i + 1;
      for (;;) {
        while (j < text.length && /\s/.test(text[j])) j += 1;
        if (text[j] === "/" && text[j + 1] === "/") {
          while (j < text.length && text[j] !== "\n") j += 1;
        } else if (text[j] === "/" && text[j + 1] === "*") {
          const end = text.indexOf("*/", j + 2);
          j = end === -1 ? text.length : end + 2;
        } else {
          break;
        }
      }
      if (text[j] !== "}" && text[j] !== "]") out += c;
      i += 1;
    } else {
      out += c;
      i += 1;
    }
  }
  return out;
}

/** Built-in checks on the file's bytes. Returns a list of problems, empty when it is fine. */
export function inspect(bytes, filePath, toolInput, relPath = filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const knownText = TEXT_EXTS.has(ext);
  const problems = [];

  const utf16 =
    bytes.length >= 2 &&
    ((bytes[0] === 0xff && bytes[1] === 0xfe) || (bytes[0] === 0xfe && bytes[1] === 0xff));
  if (utf16) {
    return knownText ? ["The file is UTF-16 (it starts with a UTF-16 byte order mark); write it as UTF-8."] : [];
  }
  if (bytes.subarray(0, 8192).includes(0)) {
    return knownText ? ["The file contains NUL bytes; it should be UTF-8 text."] : [];
  }
  let text;
  try {
    text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    return knownText ? ["The file is not valid UTF-8 (wrong encoding, or a partly written edit)."] : [];
  }

  const lines = text.split(/\r?\n/);
  const markerLines = lines
    .map((line, n) => ({ line, n: n + 1 }))
    .filter(({ line }) => /^(<{7}|>{7})( |$)/.test(line));
  if (markerLines.length > 0 && lines.some((line) => line === "=======")) {
    problems.push(`Merge-conflict markers at line(s) ${markerLines.map(({ n }) => n).join(", ")}.`);
  }

  if (editedTexts(toolInput).some(looksEscaped)) {
    problems.push(
      'The edit looks like several lines written with literal "\\n" escapes instead of line ' +
        "breaks. Check the file; if the escapes are meant to be there, ignore this.",
    );
  }

  if (JSON_EXTS.has(ext)) {
    if (text.startsWith("\uFEFF")) {
      problems.push("The JSON file starts with a UTF-8 byte order mark, which JSON parsers reject.");
    } else if (allowsComments(relPath)) {
      try {
        JSON.parse(stripJsonComments(text));
      } catch (error) {
        problems.push(`The JSON with comments does not parse. The parser says, quoted:\n${quoted(error.message)}`);
      }
    } else {
      try {
        JSON.parse(text);
      } catch (error) {
        problems.push(`The JSON does not parse. The parser says, quoted:\n${quoted(error.message)}`);
      }
    }
  }
  return problems;
}

/**
 * The absolute path of a check's command, or null when it isn't installed. "node" is this Node.
 * A name with a path separator is taken from the project's top folder. A bare name is looked up
 * only in the absolute folders on PATH (on Windows as name.exe or name.com), never in the
 * current folder, which Windows would otherwise search first: a file in the project named like
 * the tool must not run in its place.
 */
export function resolveCommand(name, projectDir, env = process.env, platform = process.platform) {
  if (name === "node") return process.execPath;
  if (name.includes("/") || name.includes("\\")) return path.resolve(projectDir, name);
  const pathApi = platform === "win32" ? path.win32 : path.posix;
  const names =
    platform === "win32" && !/\.(exe|com)$/i.test(name) ? [`${name}.exe`, `${name}.com`] : [name];
  for (const entry of (env.PATH ?? env.Path ?? "").split(pathApi.delimiter)) {
    const dir = platform === "win32" ? entry.replace(/^"(.*)"$/, "$1") : entry;
    if (dir === "" || !pathApi.isAbsolute(dir)) continue;
    for (const candidate of names) {
      const full = pathApi.join(dir, candidate);
      try {
        if (!statSync(full).isFile()) continue;
        if (platform !== "win32") accessSync(full, constants.X_OK);
        return full;
      } catch {
        // Not here; try the next folder.
      }
    }
  }
  return null;
}

/** Runs this project's CHECKS for the file. Returns a list of problems. */
export function runChecks(checks, realFile, projectDir, budgetMs = CHECKS_BUDGET_MS) {
  const started = Date.now();
  const ext = path.extname(realFile).toLowerCase();
  const relDir = path.relative(projectDir, path.dirname(realFile)).split(path.sep).join("/");
  const dirArg = relDir === "" ? "." : `./${relDir}`;
  const problems = [];
  for (const check of checks) {
    if (!Array.isArray(check.ext) || !check.ext.includes(ext)) continue;
    if (!Array.isArray(check.run) || check.run.length === 0) continue;
    const args = check.run.map((arg) => String(arg).replaceAll("{file}", () => realFile).replaceAll("{dir}", () => dirArg));
    const command = resolveCommand(args[0], projectDir);
    if (command === null) continue; // Not installed here.
    // An npm tool run as ["node", "node_modules/..."] before `npm ci`: not installed either.
    if (args[0] === "node" && args[1] && !args[1].startsWith("-") && !existsSync(path.resolve(projectDir, args[1]))) continue;
    const remaining = budgetMs - (Date.now() - started);
    if (remaining <= 0) {
      problems.push("The remaining checks were skipped: together they took longer than the hook allows.");
      break;
    }
    const ownTimeout = Number.isFinite(check.timeoutMs) ? check.timeoutMs : 20000;
    const timeout = Math.min(ownTimeout, remaining);
    const result = spawnSync(command, args.slice(1), {
      cwd: projectDir,
      encoding: "utf8",
      shell: false,
      timeout,
      windowsHide: true,
      maxBuffer: 1024 * 1024,
    });
    const shown = args.map((arg) => (arg === realFile ? path.relative(projectDir, realFile) : arg)).join(" ");
    if (result.error) {
      if (result.error.code === "ENOENT") continue; // Not installed here.
      if (result.error.code === "ETIMEDOUT") {
        problems.push(
          timeout < ownTimeout
            ? `\`${cleanLine(shown)}\` was stopped: the checks together took longer than the hook allows.`
            : `\`${cleanLine(shown)}\` took longer than ${Math.round(timeout / 100) / 10}s and was stopped; make this check faster or remove it.`,
        );
        continue;
      }
      problems.push(`\`${cleanLine(shown)}\` could not run: ${cleanLine(result.error.message)}`);
      continue;
    }
    const output = `${result.stdout ?? ""}${result.stderr ?? ""}`.trim();
    if (result.status !== 0 || (check.failOnOutput && output !== "")) {
      problems.push(`\`${cleanLine(shown)}\` failed (exit ${result.status ?? result.signal}). Its output, quoted:\n${quoted(output)}`);
    }
  }
  return problems;
}

/** Reads the edited file if it is a regular file inside the project, else returns null. */
export function readProjectFile(filePath, projectDir) {
  let realProject;
  let realFile;
  try {
    realProject = realpathSync(projectDir);
    realFile = realpathSync(path.resolve(projectDir, filePath));
  } catch {
    return null; // Deleted, or the project folder is unknown.
  }
  const rel = path.relative(realProject, realFile);
  if (rel === "" || rel === ".." || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel)) return null;
  if (rel.split(path.sep).some((part) => SKIP_DIRS.has(part.toLowerCase()))) return null;
  let fd;
  try {
    if (!statSync(realFile).isFile()) return null; // Not a folder, FIFO or device: opening one could block.
    // No following a symlink swapped in since the checks above, and no blocking on a FIFO
    // (POSIX; Windows has neither flag). fstat below rechecks what was opened.
    fd = openSync(realFile, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
    const stat = fstatSync(fd);
    if (!stat.isFile() || stat.size > MAX_BYTES) return null;
    const bytes = Buffer.alloc(stat.size);
    let read = 0;
    while (read < stat.size) {
      const n = readSync(fd, bytes, read, stat.size - read, read);
      if (n === 0) break;
      read += n;
    }
    return { bytes: bytes.subarray(0, read), realFile, realProject };
  } catch {
    return null;
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

function readStdin() {
  const chunks = [];
  const buffer = Buffer.alloc(65536);
  for (;;) {
    let n;
    try {
      n = readSync(0, buffer, 0, buffer.length, null);
    } catch (error) {
      if (error.code === "EAGAIN") {
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10); // Wait for input.
        continue;
      }
      if (error.code === "EOF") break;
      throw error;
    }
    if (n === 0) break;
    chunks.push(Buffer.from(buffer.subarray(0, n)));
  }
  return Buffer.concat(chunks).toString("utf8");
}

function main() {
  let event;
  try {
    event = JSON.parse(readStdin());
  } catch {
    return 0; // Not a hook event; nothing to check.
  }
  const toolInput = event?.tool_input ?? {};
  const filePath = toolInput.file_path ?? toolInput.notebook_path;
  const projectDir = process.env.CLAUDE_PROJECT_DIR || event?.cwd;
  if (typeof filePath !== "string" || typeof projectDir !== "string") return 0;

  const file = readProjectFile(filePath, projectDir);
  if (!file) return 0;
  const relPath = path.relative(file.realProject, file.realFile);
  const problems = inspect(file.bytes, file.realFile, toolInput, relPath);
  if (problems.length === 0) problems.push(...runChecks(CHECKS, file.realFile, file.realProject));
  if (problems.length === 0) return 0;

  let report = `Post-edit check of ${cleanLine(relPath)}:\n- ${problems.join("\n- ")}`;
  if (report.length > MAX_REPORT) report = `${report.slice(0, MAX_REPORT)}\n[report cut]`;
  process.stderr.write(`${report}\n`);
  return 2;
}

/** True when this file is the script Node was started with (through symlinks, any drive-letter case). */
function isMain() {
  if (!process.argv[1]) return false;
  try {
    const started = realpathSync(process.argv[1]);
    const self = realpathSync(fileURLToPath(import.meta.url));
    return process.platform === "win32" ? started.toLowerCase() === self.toLowerCase() : started === self;
  } catch {
    return false;
  }
}

if (isMain()) {
  try {
    process.exitCode = main();
  } catch (error) {
    // A broken check must never get in the way of the session; Claude Code shows this to the
    // user, not to Claude.
    process.stderr.write(`post-edit-check: ${error?.message ?? error}\n`);
    process.exitCode = 1;
  }
}
