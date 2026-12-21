// The decision logic behind .github/workflows/security-scan.yml, the Claude Security gate on pull
// requests (see the ADR that added it). Copied from KenProle/claude-plugins dev-workflow {{PLUGIN_VERSION}},
// which took it from Tally's gate (kenprole/tally PR 174). CI tooling only: it never ships with the project.
// Tested by .github/security-scan.test.mjs (`node --test .github/security-scan.test.mjs`, no install).
//
//   node .github/security-scan.mjs decide --paths FILE --repo OWNER/NAME --head-repo OWNER/NAME --author LOGIN --actor LOGIN < NUL-separated changed files
//   node .github/security-scan.mjs verdict --head SHA --merge-base SHA --mode MODE --effort TIER DIR_OR_STAMP
//
// The workflow runs this file as it is in the pull request's BASE commit, copied out with `git show`, so
// it must stay self-contained: Node built-ins only, no import of anything else in the repository.
//
// Everything it reads comes from a pull request or from the scan of one, so nothing a pull request
// controls (file names, the scan's own text) is printed raw: the output goes into $GITHUB_OUTPUT and the
// job summary, where a stray newline or Markdown would be an injection.

import { readFileSync, readdirSync, realpathSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'

export const DEFAULT_PATHS = '.github/security-scan-paths.txt'
const MAX_LIST_BYTES = 4 << 20 // the changed-file list on stdin
const MAX_STAMP_BYTES = 1 << 20 // the scan's revision stamp
const MAX_COUNT = 1 << 24 // the largest count a stamp may carry
const MAX_PATTERN_BYTES = 200
const MAX_PATH_BYTES = 4096
const DEPENDABOT = 'dependabot[bot]'
const WORKFLOWS_PREFIX = '.github/workflows/'
/**
 * The root files Dependabot updates for this project, besides workflows. A Dependabot pull request that
 * changes only these and workflows passes without a scan; any other file fails it, since Dependabot runs
 * cannot use the scan token. new-project sets this for the stack: npm `package.json` and
 * `package-lock.json`, Go `go.mod` and `go.sum`, none when Dependabot updates only GitHub Actions.
 */
export const DEPENDABOT_MANIFESTS = new Set([{{DEPENDABOT_MANIFESTS}}])
const HEX_SHA = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/

// ---- decide ---------------------------------------------------------------

/**
 * Turns a glob into a full-match regular expression. "**" matches across directories, "*" and "?" within
 * one name. A pattern with no "/" is matched against the file's base name, like a .gitignore line.
 */
export function globToRegExp(glob) {
  let re = '^'
  if (!glob.includes('/')) re += '(?:.*/)?'
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i]
    if (c === '*') {
      if (glob[i + 1] === '*' && glob[i + 2] === '/') {
        // "**/" also matches no directory at all, like .gitignore.
        re += '(?:.*/)?'
        i += 2
      } else if (glob[i + 1] === '*') {
        re += '.*'
        i++
      } else {
        re += '[^/]*'
      }
    } else if (c === '?') {
      re += '[^/]'
    } else {
      re += c.replace(/[.*+?^${}()|[\]\\/-]/g, '\\$&')
    }
  }
  return new RegExp(re + '$', 's')
}

/**
 * Reads the path list: one glob per line, "#" starts a comment, a leading "!" names files that do not
 * need a scan. For each file the last matching line wins, and a file that no line matches is scanned, so
 * a new kind of file errs towards scanning.
 */
export function parseRules(text, name = DEFAULT_PATHS) {
  const rules = []
  text
    .replace(/\r\n/g, '\n')
    .split('\n')
    .forEach((raw, i) => {
      let line = raw
      const hash = line.indexOf('#')
      if (hash >= 0) line = line.slice(0, hash)
      line = line.trim()
      if (line === '') return
      const skip = line.startsWith('!')
      const glob = skip ? line.slice(1) : line
      if (glob === '' || Buffer.byteLength(glob) > MAX_PATTERN_BYTES || /[\0\r\n]/.test(glob)) {
        throw new Error(`${name}:${i + 1}: unusable pattern`)
      }
      // The text comes from our own reviewed file and was checked above to be one short line, so it is
      // safe to echo.
      rules.push({ text: glob, skip, re: globToRegExp(glob) })
    })
  if (rules.length === 0) throw new Error(`${name} has no patterns`)
  return rules
}

/** Whether a file must be scanned, and which pattern said so ("" when none matched and the default applied). */
export function needsScan(rules, file) {
  let scan = true
  let by = ''
  for (const r of rules) {
    if (r.re.test(file)) {
      scan = !r.skip
      by = r.text
    }
  }
  return { scan, by }
}

/** Splits the NUL-separated list `git diff --name-only -z` prints, so a file name with a newline stays one name. */
export function splitFiles(buf) {
  return buf
    .toString('utf8')
    .split('\0')
    .filter((f) => f.length > 0)
}

function onlyDependabotFiles(files) {
  if (files.length === 0) return false
  return files.every(
    (f) => !f.includes('..') && (f.startsWith(WORKFLOWS_PREFIX) || DEPENDABOT_MANIFESTS.has(f)),
  )
}

/**
 * Applies the path list, then the fork and Dependabot rules. Returns { decision, reason } where decision is scan, skip,
 * skip-dependabot or fail-no-token. Both values are fixed strings or text from our own path list.
 */
export function decide(rules, files, { tooBig = false, emptyDiff = false, fromFork = false, author = '', actor = '' } = {}) {
  let decision
  let reason
  if (files.length === 0 && emptyDiff && !tooBig) {
    // The workflow ran a diff it trusts and it listed nothing: the branch changes nothing relative to
    // where it parted from the base, so there is nothing to scan (a scan of an empty diff could never
    // pass). Only the workflow's positive word counts: an empty list on its own is scanned, so an older or
    // edited workflow that leaves the list empty fails closed.
    return { decision: 'skip', reason: 'the pull request changes no file' }
  } else if (files.length === 0 || tooBig || files.some((f) => Buffer.byteLength(f) > MAX_PATH_BYTES)) {
    // A list that cannot be read is never a reason to skip.
    decision = 'scan'
    reason = 'the changed files could not be listed'
  } else {
    decision = 'skip'
    reason = 'no security-sensitive file changed'
    for (const f of files) {
      const { scan, by } = needsScan(rules, f)
      if (scan) {
        decision = 'scan'
        reason = by === '' ? 'a changed file matches no pattern, so it is scanned' : `a changed file matches ${by}`
        break
      }
    }
  }
  if (decision === 'skip') return { decision, reason }
  // The scan needs the token, which Dependabot runs and fork runs never get. A Dependabot pull request is
  // never scanned, even when a person starts the run: its workflow file may bump claude-code-action itself,
  // and that unreviewed version would then hold the token.
  if (author === DEPENDABOT) {
    if (actor === DEPENDABOT && onlyDependabotFiles(files)) {
      return {
        decision: 'skip-dependabot',
        reason: 'Dependabot update of workflows or the listed manifest files, left to the pull request review (and, for manifests, the vulnerability check)',
      }
    }
    return { decision: 'fail-no-token', reason: 'Dependabot pull requests cannot use the scan token' }
  }
  if (fromFork) return { decision: 'fail-no-token', reason: 'pull requests from forks cannot use the scan token' }
  return { decision, reason }
}

function runDecide(args, stdin, out) {
  const { values } = parseArgs({
    args,
    options: {
      paths: { type: 'string', default: DEFAULT_PATHS },
      repo: { type: 'string', default: '' },
      'head-repo': { type: 'string', default: '' },
      // Set by the workflow only when a diff it trusts listed nothing; without it an empty list is scanned.
      'empty-diff': { type: 'boolean', default: false },
      author: { type: 'string', default: '' },
      actor: { type: 'string', default: '' },
    },
    strict: true,
    allowPositionals: false,
  })
  if (!values.repo) throw new Error('--repo is required')
  const rules = parseRules(readFileSync(values.paths, 'utf8'), values.paths)
  const raw = stdin.subarray(0, MAX_LIST_BYTES + 1)
  const tooBig = raw.length > MAX_LIST_BYTES
  const files = tooBig ? [] : splitFiles(raw)
  // A deleted head repository arrives as an empty name, which counts as a fork.
  const fromFork = values['head-repo'].toLowerCase() !== values.repo.toLowerCase()
  const { decision, reason } = decide(rules, files, {
    tooBig,
    emptyDiff: values['empty-diff'],
    fromFork,
    author: values.author,
    actor: values.actor,
  })
  out.write(`decision=${decision}\nreason=${reason}\n`)
}

// ---- verdict --------------------------------------------------------------

/** Keeps a string safe to put in a Markdown line: ASCII letters, digits and plain punctuation, shortened. */
export function printable(s) {
  let out = ''
  for (const ch of String(s)) {
    out += /^[A-Za-z0-9 .,:;_\-/()']$/.test(ch) ? ch : '?'
    if (out.length >= 160) return out + '...'
  }
  return out
}

/**
 * Text the scan wrote, made printable and put in a code span, so GitHub cannot turn a URL in it into a
 * link (printable() already removed any backtick that could end the span).
 */
export const quoted = (s) => '`' + printable(s) + '`'

/**
 * Accepts the stamp file itself, or a directory holding exactly one
 * CLAUDE-SECURITY-*\/CLAUDE-SECURITY-REVISION-*.json (a fresh checkout has none, so two means something
 * is wrong).
 */
export function findStamp(arg) {
  if (!arg) throw new Error('verdict needs the stamp file or the directory holding the report')
  let st
  try {
    st = statSync(arg)
  } catch {
    throw new Error('no report was found')
  }
  if (!st.isDirectory()) return arg
  const matches = []
  for (const dir of readdirSync(arg, { withFileTypes: true })) {
    if (!dir.isDirectory() || !dir.name.startsWith('CLAUDE-SECURITY-')) continue
    for (const f of readdirSync(join(arg, dir.name), { withFileTypes: true })) {
      if (f.isFile() && f.name.startsWith('CLAUDE-SECURITY-REVISION-') && f.name.endsWith('.json')) {
        matches.push(join(arg, dir.name, f.name))
      }
    }
  }
  if (matches.length === 0) throw new Error('the scan wrote no revision stamp')
  if (matches.length > 1) throw new Error(`found ${matches.length} revision stamps, expected one`)
  return matches[0]
}

const isObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v)
const isCount = (v) => Number.isInteger(v) && v >= 0 && v <= MAX_COUNT

/**
 * Parses and checks the stamp. Every field the verdict relies on must be present and of the right type:
 * a missing count is a failure, never a zero.
 */
export function parseStamp(text) {
  if (Buffer.byteLength(text) > MAX_STAMP_BYTES) throw new Error('the revision stamp is too large to trust')
  let s
  try {
    s = JSON.parse(text)
  } catch {
    throw new Error('the revision stamp is not valid JSON')
  }
  if (!isObject(s)) throw new Error('the revision stamp is not valid JSON')
  const f = s.findings
  const counts = ['total', 'critical', 'high', 'medium', 'low']
  if (!isObject(f) || counts.some((k) => f[k] === undefined || f[k] === null)) {
    throw new Error('the revision stamp has no finding counts')
  }
  const v = s.verification
  if (
    !isObject(v) ||
    typeof v.status !== 'string' ||
    v.researchers_dispatched === undefined ||
    v.researchers_returned === undefined
  ) {
    throw new Error('the revision stamp has no verification record')
  }
  const all = [...counts.map((k) => f[k]), v.researchers_dispatched, v.researchers_returned]
  for (const k of ['unreviewed_candidate_sites', 'incomplete_panel_candidates']) {
    if (v[k] !== undefined && v[k] !== null) all.push(v[k])
  }
  // Negative counts could cancel others out and fractions or huge ones could upset the sums, so all are refused.
  if (!all.every(isCount)) throw new Error('the revision stamp has a count out of range (not a whole number from 0)')
  return s
}

/** Why the stamp is not for the scan the workflow asked for, or "" when it is. */
export function expectationProblem(s, { head, mergeBase, mode, effort }) {
  const rev = isObject(s.revision) ? s.revision : {}
  if (typeof rev.commit !== 'string' || rev.commit.toLowerCase() !== head.toLowerCase()) {
    return 'the stamp is for a different commit than the pull request head'
  }
  // The plugin records the commit the change was diffed from as revision.merge_base. Another one means the
  // scan read a different range than the pull request, such as only its last commit.
  if (typeof rev.merge_base !== 'string' || rev.merge_base.toLowerCase() !== mergeBase.toLowerCase()) {
    return "the scan was not of the pull request's whole range"
  }
  // A change scan given --scope reads only those paths of the diff.
  if (!Array.isArray(s.scope) || s.scope.length !== 0) return 'the scan was limited to some paths'
  if (s.mode !== mode) return `the stamp is not from a ${printable(mode)} scan`
  if (s.effort !== effort) return `the stamp is not from a scan at ${printable(effort)} effort`
  const rs = s.run_shape
  if (!isObject(rs) || !Number.isInteger(rs.diff_files) || rs.diff_files < 1 || rs.empty_diff === true) {
    return 'the scan covered no changed file'
  }
  return ''
}

/**
 * Why a scan that returned and verified may still not cover the whole change: a narrowed scan or
 * unreviewed candidates would otherwise record "verified" with no findings and pass. Fields the stamp does
 * not carry count as a failure, like the finding counts do.
 */
export function incompleteProblem(s) {
  const v = s.verification
  const rs = s.run_shape
  if (
    typeof s.scan_prefix !== 'string' ||
    !isObject(rs) ||
    !Array.isArray(rs.skipped_components) ||
    typeof rs.empty_scope !== 'boolean' ||
    !isCount(v.unreviewed_candidate_sites) ||
    !isCount(v.incomplete_panel_candidates)
  ) {
    return 'the stamp does not say what the scan covered'
  }
  if (s.scan_prefix !== '') return 'the scan was limited to one directory'
  if (rs.empty_scope) return "the scan's scope was empty"
  if (rs.skipped_components.length > 0) return `the scan skipped ${rs.skipped_components.length} component(s)`
  const left = v.unreviewed_candidate_sites + v.incomplete_panel_candidates
  if (left > 0) return `${left} candidate(s) were not fully reviewed`
  return ''
}

/** The verdict: { ok, why }. Anything the scan cannot vouch for is a failure. */
export function judge(s, want) {
  const mismatch = expectationProblem(s, want)
  if (mismatch) return { ok: false, why: mismatch }
  const f = s.findings
  if (f.critical + f.high + f.medium + f.low !== f.total) return { ok: false, why: 'the finding counts do not add up' }
  const v = s.verification
  if (v.status !== 'verified') {
    let why = `verification status is ${quoted(v.status)}`
    if (typeof v.reason === 'string' && v.reason !== '') why += ` (${quoted(v.reason)})`
    return { ok: false, why }
  }
  if (v.researchers_dispatched < 1) return { ok: false, why: 'no researcher was dispatched' }
  if (v.researchers_returned < v.researchers_dispatched) {
    return { ok: false, why: `${v.researchers_returned} of ${v.researchers_dispatched} researchers returned` }
  }
  const gap = incompleteProblem(s)
  if (gap) return { ok: false, why: gap }
  // Medium blocks too: a planted stored XSS in Tally's rollout was rated medium (owner's decision, 2026-12-21).
  const blocking = f.critical + f.high + f.medium
  if (blocking > 0) return { ok: false, why: `${blocking} verified critical, high or medium finding(s)` }
  return { ok: true, why: '' }
}

const failedSummary = (why) =>
  `## Security scan\n\nResult: **failed** - ${quoted(why)}.\n\nThe scan could not vouch for this change, so the check fails rather than passes.\n`

/** The job summary for a stamp, and whether the job passes. */
export function verdictReport(s, want) {
  const { ok, why } = judge(s, want)
  const commit =
    isObject(s.revision) && typeof s.revision.commit === 'string' && HEX_SHA.test(s.revision.commit)
      ? s.revision.commit.slice(0, 12)
      : 'unknown'
  const effort = typeof s.effort === 'string' ? quoted(s.effort) : 'unknown'
  const f = s.findings
  const v = s.verification
  const older = isCount(f.older_than_the_change) ? f.older_than_the_change : 0
  let text = ok
    ? '## Security scan\n\nResult: **passed** - the scan reported no critical, high or medium findings that survived verification.\n\n'
    : // judge() builds `why` from fixed text and quoted() scan text, so it goes in as it is.
      `## Security scan\n\nResult: **failed** - ${why}.\n\n`
  text += `| Critical | High | Medium | Low |\n| ---: | ---: | ---: | ---: |\n| ${f.critical} | ${f.high} | ${f.medium} | ${f.low} |\n\n`
  if (older > 0) text += `${older} of these finding(s) predate this change; they count like the others.\n\n`
  text += `Scanned commit \`${commit}\` at ${effort} effort. Verification: ${quoted(v.status)}, ${v.researchers_returned} of ${v.researchers_dispatched} researchers returned.\n\n`
  text +=
    'The findings are in the `claude-security-report` artifact of this run (private repositories only). Low findings do not block the merge. ' +
    'A clean result is a model reading of the change, not proof that it is safe, and it does not replace the code and security reviews.\n'
  return { ok, text }
}

function runVerdict(args, out) {
  const { values, positionals } = parseArgs({
    args,
    options: {
      head: { type: 'string', default: '' },
      'merge-base': { type: 'string', default: '' },
      mode: { type: 'string', default: '' },
      effort: { type: 'string', default: '' },
    },
    strict: true,
    allowPositionals: true,
  })
  if (positionals.length !== 1) {
    throw new Error('usage: security-scan.mjs verdict --head SHA --merge-base SHA --mode MODE --effort TIER DIR_OR_STAMP')
  }
  // All are required: an empty one would let a stamp from some other scan through.
  if (!values.head || !values['merge-base'] || !values.mode || !values.effort) {
    throw new Error('--head, --merge-base, --mode and --effort are all required')
  }
  if (!HEX_SHA.test(values.head.toLowerCase())) throw new Error('--head is not a full commit id')
  if (!HEX_SHA.test(values['merge-base'].toLowerCase())) throw new Error('--merge-base is not a full commit id')
  let s
  try {
    s = parseStamp(readFileSync(findStamp(positionals[0])).toString('utf8'))
  } catch (e) {
    out.write(failedSummary(e.message))
    return false
  }
  const { ok, text } = verdictReport(s, {
    head: values.head,
    mergeBase: values['merge-base'],
    mode: values.mode,
    effort: values.effort,
  })
  out.write(text)
  return ok
}

function main() {
  const [cmd, ...args] = process.argv.slice(2)
  try {
    if (cmd === 'decide') {
      runDecide(args, readFileSync(0), process.stdout)
    } else if (cmd === 'verdict') {
      if (!runVerdict(args, process.stdout)) process.exitCode = 1
    } else {
      throw new Error('usage: security-scan.mjs decide|verdict ...')
    }
  } catch (e) {
    process.stderr.write(`security-scan: ${e.message}\n`)
    process.exitCode = 2
  }
}

// Node resolves symlinks in import.meta.url, so the script's own path is resolved the same way: run
// through a symlink it must still act, never exit 0 having printed nothing. The workflow's last step also
// fails a run with no decision, or a scan without a printed "passed" verdict.
const invokedAs = (() => {
  try {
    return process.argv[1] ? pathToFileURL(realpathSync(process.argv[1])).href : ''
  } catch {
    return ''
  }
})()
if (invokedAs === import.meta.url) main()
