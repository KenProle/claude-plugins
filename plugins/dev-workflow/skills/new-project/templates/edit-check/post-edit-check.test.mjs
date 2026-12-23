// Tests for the post-edit check hook template. Run from the plugin repository:
//   node --test plugins/dev-workflow/skills/new-project/templates/edit-check/post-edit-check.test.mjs
// Plain Node 22 or later, no install. Not copied into projects.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, test } from "node:test";
import { fileURLToPath } from "node:url";

import {
  editedTexts,
  inspect,
  looksEscaped,
  allowsComments,
  cleanLine,
  readProjectFile,
  resolveCommand,
  runChecks,
  stripJsonComments,
} from "./post-edit-check.mjs";

const HOOK = fileURLToPath(new URL("./post-edit-check.mjs", import.meta.url));
const scratch = realpathSync(mkdtempSync(path.join(tmpdir(), "post-edit-check-")));
const project = path.join(scratch, "project");
const outside = path.join(scratch, "outside");
mkdirSync(path.join(project, "src"), { recursive: true });
mkdirSync(path.join(project, "node_modules", "pkg"), { recursive: true });
mkdirSync(outside);
after(() => rmSync(scratch, { recursive: true, force: true }));

const utf8 = (text) => Buffer.from(text, "utf8");
// Windows refuses symlinks without Developer Mode or admin rights; those tests are skipped there.
const trySymlink = (target, link, type) => {
  try {
    symlinkSync(target, link, type);
    return true;
  } catch (error) {
    if (error.code === "EPERM") return false;
    throw error;
  }
};
const BS = "\\";

test("cleanLine keeps text on one line", () => {
  assert.equal(cleanLine("a\n- fake bullet\r\nb\u001b[38:5:1mc"), "a - fake bullet bc");
});

describe("looksEscaped", () => {
  test("flags several lines written with literal escapes", () => {
    assert.equal(looksEscaped(`# Title${BS}n${BS}n- one${BS}n- two${BS}n`), true);
    assert.equal(looksEscaped(`function f() {${BS}n  return 1;${BS}n}${BS}n`), true);
  });
  test("leaves ordinary code alone", () => {
    assert.equal(looksEscaped(`console.log("a${BS}nb")`), false);
    assert.equal(looksEscaped(`const s = "x${BS}ny${BS}nz${BS}nw";`), false);
    assert.equal(looksEscaped(`line one${BS}n  two${BS}n  three\nreal newline`), false);
  });
});

test("editedTexts collects Write, Edit, MultiEdit and NotebookEdit text", () => {
  assert.deepEqual(editedTexts({ content: "a" }), ["a"]);
  assert.deepEqual(editedTexts({ new_string: "b", old_string: "x" }), ["b"]);
  assert.deepEqual(editedTexts({ edits: [{ new_string: "c" }, { new_string: "d" }, null] }), ["c", "d"]);
  assert.deepEqual(editedTexts({ new_source: "e" }), ["e"]);
  assert.deepEqual(editedTexts(null), []);
});

test("stripJsonComments keeps strings and drops comments and trailing commas", () => {
  const text = '{\n  // note\n  "a": "http://x/*y*/", /* c */\n  "b": [1, 2,],\n}';
  assert.deepEqual(JSON.parse(stripJsonComments(text)), { a: "http://x/*y*/", b: [1, 2] });
  assert.deepEqual(JSON.parse(stripJsonComments('{"q": "say \\"//\\""}')), { q: 'say "//"' });
  assert.deepEqual(JSON.parse(stripJsonComments('{"a": ",]", "b": ", }"}')), { a: ",]", b: ", }" });
  assert.deepEqual(JSON.parse(stripJsonComments('[1, // last\n]')), [1]);
});

describe("inspect", () => {
  test("a clean file passes", () => {
    assert.deepEqual(inspect(utf8("export const a = 1;\n"), "a.ts", { content: "export const a = 1;\n" }), []);
  });
  test("UTF-16, NUL bytes and invalid UTF-8 fail for text files only", () => {
    const utf16 = Buffer.from([0xff, 0xfe, 0x61, 0x00]);
    assert.match(inspect(utf16, "a.md", {})[0], /UTF-16/);
    assert.deepEqual(inspect(utf16, "a.png", {}), []);
    assert.match(inspect(Buffer.from([0x61, 0x00, 0x62]), "a.py", {})[0], /NUL/);
    assert.match(inspect(Buffer.from([0x61, 0xe9, 0x62]), "a.txt", {})[0], /not valid UTF-8/);
    assert.deepEqual(inspect(Buffer.from([0x61, 0xe9, 0x62]), "a.bin", {}), []);
  });
  test("merge-conflict markers fail", () => {
    const text = "a\n<<<<<<< HEAD\nb\n=======\nc\n>>>>>>> main\n";
    assert.match(inspect(utf8(text), "a.js", {})[0], /line\(s\) 2, 6/);
    assert.deepEqual(inspect(utf8("Title\n=======\n"), "a.md", {}), []);
  });
  test("an escaped edit is reported", () => {
    const edit = `a${BS}n  b${BS}n  c${BS}n`;
    assert.match(inspect(utf8(edit), "a.md", { content: edit })[0], /literal/);
  });
  test("only known JSON-with-comments files may hold comments", () => {
    for (const name of ["tsconfig.json", "tsconfig.app.json", "jsconfig.json", "x.jsonc", ".vscode/settings.json", ".devcontainer/devcontainer.json", ".eslintrc.json"]) {
      assert.equal(allowsComments(name), true, name);
    }
    for (const name of ["x.json", ".claude/settings.json", ".mcp.json", "package.json", "plugin.json", "a.ipynb"]) {
      assert.equal(allowsComments(name), false, name);
    }
    // Only folders inside the project count: a project under ~/.vscode/ is still strict.
    assert.match(inspect(utf8('{"a": 1,}'), "/home/u/.vscode/extensions/p/.claude/settings.json", {}, ".claude/settings.json")[0], /does not parse/);
  });
  test("JSON must parse; JSON with comments is accepted where allowed", () => {
    assert.deepEqual(inspect(utf8('{"a": 1}'), "x.json", {}), []);
    assert.match(inspect(utf8('{"a": 1,,}'), "x.json", {})[0], /does not parse/);
    const commented = '{\n  // strict mode\n  "compilerOptions": {"strict": true},\n}';
    assert.deepEqual(inspect(utf8(commented), "tsconfig.json", {}), []);
    assert.deepEqual(inspect(utf8(commented), "settings.jsonc", {}), []);
    assert.match(inspect(utf8(commented), "package.json", {})[0], /does not parse/);
    assert.match(inspect(utf8(commented), "app.webmanifest", {})[0], /does not parse/);
    assert.match(inspect(utf8('{"a": 1,}'), ".claude/settings.json", {})[0], /does not parse/);
    assert.match(inspect(utf8('{"a": 1,}'), "x.json", {})[0], /does not parse/);
    assert.match(inspect(utf8('\uFEFF{"a": 1}'), "x.json", {})[0], /byte order mark/);
  });
});

describe("readProjectFile", () => {
  writeFileSync(path.join(project, "src", "a.txt"), "hello\n");
  writeFileSync(path.join(project, "..odd.txt"), "odd\n");
  writeFileSync(path.join(project, "node_modules", "pkg", "i.js"), "x\n");
  writeFileSync(path.join(outside, "secret.txt"), "secret\n");
  const linked = trySymlink(path.join(outside, "secret.txt"), path.join(project, "link.txt"));

  test("reads a file inside the project, by absolute or relative path", () => {
    assert.equal(readProjectFile(path.join(project, "src", "a.txt"), project).bytes.toString(), "hello\n");
    assert.equal(readProjectFile("src/a.txt", project).bytes.toString(), "hello\n");
    assert.ok(readProjectFile("..odd.txt", project));
  });
  test("skips a symlink that points outside the project", (t) => {
    if (!linked) return t.skip("symlinks not permitted here");
    assert.equal(readProjectFile("link.txt", project), null);
  });
  test("skips files outside the project, in node_modules, and folders", () => {
    assert.equal(readProjectFile(path.join(outside, "secret.txt"), project), null);
    assert.equal(readProjectFile("../outside/secret.txt", project), null);
    assert.equal(readProjectFile("node_modules/pkg/i.js", project), null);
    assert.equal(readProjectFile("src", project), null);
    assert.equal(readProjectFile("missing.txt", project), null);
    if (process.platform !== "win32") {
      spawnSync("mkfifo", [path.join(project, "pipe.json")]);
      assert.equal(readProjectFile("pipe.json", project), null);
    }
  });
});

describe("resolveCommand", () => {
  const bin = path.join(scratch, "bin");
  mkdirSync(bin);
  const fakeName = process.platform === "win32" ? "fake-tool.exe" : "fake-tool";
  for (const dir of [bin, project]) {
    writeFileSync(path.join(dir, fakeName), "#!/bin/sh\nexit 0\n");
    chmodSync(path.join(dir, fakeName), 0o755);
  }

  test("node is this Node", () => {
    assert.equal(resolveCommand("node", project), process.execPath);
  });
  test("a bare name is found only in absolute PATH folders, never the project folder", () => {
    const env = { PATH: [".", "", "relative/dir", bin].join(path.delimiter) };
    assert.equal(resolveCommand("fake-tool", project, env), path.join(bin, fakeName));
    assert.equal(resolveCommand("fake-tool", project, { PATH: "." }), null);
    assert.equal(resolveCommand("no-such-tool-xyz", project, env), null);
  });
  test("a name with a path separator is taken from the project folder", () => {
    assert.equal(resolveCommand(`./${fakeName}`, project), path.join(project, fakeName));
  });
  test("on Windows only .exe and .com are tried, so .cmd shims are never picked", () => {
    assert.equal(resolveCommand("npx", "C:\\p", { PATH: "C:\\nowhere" }, "win32"), null);
    assert.equal(resolveCommand("npx", "C:\\p", { PATH: '"C:\\Program Files\\nowhere"' }, "win32"), null);
  });
});

describe("runChecks", () => {
  const file = path.join(project, "src", "c.js");
  writeFileSync(file, "ok\n");

  test("runs matching checks without a shell and reports failures", () => {
    const failing = [{ ext: [".js"], run: ["node", "-e", "console.error('bad ' + process.argv[1]); process.exit(3)", "{file}"] }];
    const problems = runChecks(failing, file, project);
    assert.equal(problems.length, 1);
    assert.match(problems[0], /exit 3/);
    assert.match(problems[0], /bad .*c\.js/);
  });
  test("passes {dir} as a ./relative path and runs from the project folder", () => {
    const check = [{ ext: [".js"], run: ["node", "-e", "if (process.argv[1] !== './src' || process.cwd() !== process.argv[2]) process.exit(1)", "{dir}", project] }];
    assert.deepEqual(runChecks(check, file, project), []);
  });
  test("ignores other extensions and missing tools", () => {
    assert.deepEqual(runChecks([{ ext: [".py"], run: ["node", "-e", "process.exit(1)"] }], file, project), []);
    assert.deepEqual(runChecks([{ ext: [".js"], run: ["no-such-tool-xyz", "{file}"] }], file, project), []);
    assert.deepEqual(runChecks([{ ext: [".js"], run: ["node", "node_modules/missing/bin/tool", "{file}"] }], file, project), []);
  });
  test("failOnOutput fails on output with exit 0", () => {
    const check = [{ ext: [".js"], run: ["node", "-e", "console.log('needs formatting')"], failOnOutput: true }];
    assert.match(runChecks(check, file, project)[0], /needs formatting/);
  });
  test("tool output is quoted, indented and stripped of control characters", () => {
    const check = [{ ext: [".js"], run: ["node", "-e", "console.log('\\u001b[31mred\\u001b[0m\\u0007 x\\nnext'); process.exit(1)"] }];
    const [problem] = runChecks(check, file, project);
    assert.match(problem, /Its output, quoted:\n {4}red x\n {4}next$/);
  });
  test("checks stop at the time budget", () => {
    const slow = { ext: [".js"], run: ["node", "-e", "setTimeout(() => {}, 300)"] };
    const problems = runChecks([slow, slow, slow], file, project, 250);
    assert.ok(problems.some((p) => /longer than the hook allows/.test(p)));
    assert.ok(!problems.some((p) => /make this check faster/.test(p)));
  });
  test("a slow check is stopped and reported", () => {
    const check = [{ ext: [".js"], run: ["node", "-e", "setTimeout(() => {}, 5000)"], timeoutMs: 200 }];
    assert.match(runChecks(check, file, project)[0], /longer than 0.2s/);
  });
  test("a file name with shell characters reaches the tool as one argument", () => {
    const odd = path.join(project, "src", "a; echo pwned $(id).js");
    writeFileSync(odd, "x\n");
    const check = [{ ext: [".js"], run: ["node", "-e", "process.exit(process.argv[1].endsWith('a; echo pwned $(id).js') ? 0 : 1)", "{file}"] }];
    assert.deepEqual(runChecks(check, odd, project), []);
  });
  test("a file name with $ patterns is passed unchanged", () => {
    const dollar = path.join(project, "src", "a$$b$&.js");
    writeFileSync(dollar, "x\n");
    const check = [{ ext: [".js"], run: ["node", "-e", "process.exit(process.argv[1].endsWith('a$$b$&.js') ? 0 : 1)", "{file}"] }];
    assert.deepEqual(runChecks(check, dollar, project), []);
  });
});

describe("the hook as Claude Code runs it", () => {
  const run = (event, env = {}) =>
    spawnSync(process.execPath, [HOOK], {
      input: typeof event === "string" ? event : JSON.stringify(event),
      encoding: "utf8",
      env: { ...process.env, CLAUDE_PROJECT_DIR: project, ...env },
    });

  test("a clean edit exits 0 silently", () => {
    writeFileSync(path.join(project, "good.json"), '{"a": 1}\n');
    const result = run({ hook_event_name: "PostToolUse", tool_name: "Write", tool_input: { file_path: path.join(project, "good.json"), content: '{"a": 1}\n' } });
    assert.equal(result.status, 0);
    assert.equal(result.stderr, "");
  });
  test("a broken edit exits 2 with the report on stderr", () => {
    writeFileSync(path.join(project, "bad.json"), '{"a": }\n');
    const result = run({ tool_name: "Edit", tool_input: { file_path: path.join(project, "bad.json"), new_string: '"a": }' } });
    assert.equal(result.status, 2);
    assert.match(result.stderr, /^Post-edit check of bad\.json:\n- The JSON does not parse\. The parser says, quoted:\n    /);
  });
  test("runs when started through a symlinked folder", (t) => {
    const linked = path.join(scratch, "linked-hooks");
    if (!trySymlink(path.dirname(HOOK), linked, "junction")) return t.skip("symlinks not permitted here");
    const result = spawnSync(process.execPath, [path.join(linked, path.basename(HOOK))], {
      input: JSON.stringify({ tool_input: { file_path: path.join(project, "bad.json") } }),
      encoding: "utf8",
      env: { ...process.env, CLAUDE_PROJECT_DIR: project },
    });
    assert.equal(result.status, 2);
  });
  test("falls back to the event's cwd without CLAUDE_PROJECT_DIR", () => {
    const result = run({ cwd: project, tool_input: { file_path: "bad.json" } }, { CLAUDE_PROJECT_DIR: "" });
    assert.equal(result.status, 2);
  });
  test("bad input, missing files and files outside the project exit 0", () => {
    assert.equal(run("not json").status, 0);
    assert.equal(run({ tool_input: {} }).status, 0);
    assert.equal(run({ tool_input: { file_path: path.join(project, "gone.json") } }).status, 0);
    writeFileSync(path.join(outside, "bad.json"), "{");
    assert.equal(run({ tool_input: { file_path: path.join(outside, "bad.json") } }).status, 0);
  });
});
