// Tests for the Claude Security PR gate: the path decision, the verdict on the scan's revision stamp, and
// the workflow's text. Plain Node, no install: `node --test .github/security-scan.test.mjs` (the job
// `Security scan tests` runs it on every pull request). Changing this file is itself a scan (path list).
// From KenProle/claude-plugins dev-workflow {{PLUGIN_VERSION}}, ported from Tally's Vitest suite (kenprole/tally PR 174).
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import { inspect } from 'node:util'
import {
  DEPENDABOT_MANIFESTS,
  decide,
  findStamp,
  globToRegExp,
  judge,
  needsScan,
  parseRules,
  parseStamp,
  printable,
  splitFiles,
  verdictReport,
} from './security-scan.mjs'

// new-project: real files of this project that must be scanned (its code, database, build and
// dependency files), and real files that must not (its tests and styles). At least one scanned file.
const PROJECT_SCANNED = [{{SCANNED_EXAMPLES}}]
const PROJECT_EXEMPT = [{{EXEMPT_EXAMPLES}}]

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const read = (path) => readFileSync(join(ROOT, path), 'utf8').replace(/\r\n/g, '\n')
const PATHS_TEXT = read('.github/security-scan-paths.txt')
const RULES = parseRules(PATHS_TEXT)
const WORKFLOW = read('.github/workflows/security-scan.yml')
const PROGRAM = read('.github/security-scan.mjs')

/** The few Vitest-style matchers these tests use, on node:assert. */
function expect(actual, label) {
  const say = (what) => `${label ? `${label}: ` : ''}expected ${inspect(actual)} ${what}`
  const matchers = (neg) => {
    const check = (ok, what) => assert.ok(ok !== neg, say(`${neg ? 'not ' : ''}${what}`))
    return {
      toBe: (v) => (neg ? assert.notStrictEqual(actual, v, label) : assert.strictEqual(actual, v, label)),
      toEqual: (v) => (neg ? assert.notDeepStrictEqual(actual, v, label) : assert.deepStrictEqual(actual, v, label)),
      toContain: (v) => check(actual.includes(v), `to contain ${inspect(v)}`),
      toMatch: (re) => check(new RegExp(re.source, re.flags.replace('g', '')).test(actual), `to match ${re}`),
      toHaveLength: (n) => check(actual != null && actual.length === n, `to have length ${n}`),
      toBeGreaterThan: (n) => check(actual > n, `to be greater than ${n}`),
      toBeGreaterThanOrEqual: (n) => check(actual >= n, `to be at least ${n}`),
      toBeLessThan: (n) => check(actual < n, `to be less than ${n}`),
      toThrow: (re) => (neg ? assert.doesNotThrow(actual) : assert.throws(actual, re)),
    }
  }
  return { ...matchers(false), not: matchers(true) }
}

const SAME = { fromFork: false, author: 'someone', actor: 'someone' }
const decideFor = (files, who = SAME) => decide(RULES, files, who)

describe('setup', () => {
  it('no new-project placeholder is left in the gate files', () => {
    for (const [name, text] of Object.entries({ paths: PATHS_TEXT, workflow: WORKFLOW, program: PROGRAM })) {
      expect(text, name).not.toMatch(/(^|[^$])\{\{/m)
    }
    expect(PROJECT_SCANNED.length, 'PROJECT_SCANNED').toBeGreaterThan(0)
  })
})

describe('decide', () => {
  it("this project's code, database, build and dependency files trigger a scan", () => {
    for (const f of PROJECT_SCANNED) expect(decideFor(['docs/README.md', f]).decision, f).toBe('scan')
  })

  it('workflows, secrets and Claude configuration trigger a scan', () => {
    for (const f of [
      '.github/workflows/ci.yml',
      '.github/security-scan-paths.txt',
      '.github/security-scan.mjs',
      '.env.example',
      '.claude/settings.json',
      'CLAUDE.md',
      'AGENTS.md',
      '.mcp.json',
    ]) {
      expect(decideFor([f]).decision, f).toBe('scan')
    }
  })

  it('only documentation, tests and styles pass without a scan', () => {
    const r = decideFor(['docs/maintaining.md', 'docs/adr/0001-x.md', 'README.md', ...PROJECT_EXEMPT])
    expect(r).toEqual({ decision: 'skip', reason: 'no security-sensitive file changed' })
  })

  it('a list that cannot be trusted is scanned', () => {
    expect(decideFor([]).decision).toBe('scan')
    expect(decide(RULES, [], { ...SAME, tooBig: true, emptyDiff: true }).decision).toBe('scan')
    expect(decide(RULES, ['docs/a.md'], { ...SAME, tooBig: true }).decision).toBe('scan')
    expect(decideFor(['docs/' + 'a'.repeat(5000) + '.md']).decision).toBe('scan')
  })

  it('a file name cannot add output lines', () => {
    const files = splitFiles(Buffer.from('docs/a\nreason=forged.md\0.github/workflows/ci.yml\0'))
    expect(files).toEqual(['docs/a\nreason=forged.md', '.github/workflows/ci.yml'])
    const r = decideFor(files)
    expect(r.decision).toBe('scan')
    expect(r.reason).not.toMatch(/\n|forged/)
  })

  it('a sensitive file inside a documentation directory is scanned, and so is the gate test', () => {
    for (const f of ['docs/CLAUDE.md', 'openspec/.claude/settings.json', 'docs/.claude/hooks/x.sh', '.github/security-scan.test.mjs', 'openspec/config.yaml', 'openspec/schemas/custom/schema.yaml']) {
      expect(decideFor([f]).decision, f).toBe('scan')
    }
  })

  it('a pull request whose changes are already in the base passes without a scan', () => {
    expect(decide(RULES, [], { ...SAME, emptyDiff: true })).toEqual({ decision: 'skip', reason: 'the pull request changes no file' })
    expect(decide(RULES, [], { ...SAME, fromFork: true, emptyDiff: true }).decision).toBe('skip')
    // The flag says only that the list is empty; with files listed it changes nothing.
    expect(decide(RULES, ['.claude/settings.json'], { ...SAME, emptyDiff: true }).decision).toBe('scan')
  })

  it('a file no line matches is scanned', () => {
    expect(decideFor(['no-such-dir-x/backup.sh'])).toEqual({
      decision: 'scan',
      reason: 'a changed file matches no pattern, so it is scanned',
    })
  })

  it('a fork that changes a sensitive file cannot be scanned', () => {
    expect(decideFor(['.claude/settings.json'], { ...SAME, fromFork: true })).toEqual({
      decision: 'fail-no-token',
      reason: 'pull requests from forks cannot use the scan token',
    })
  })

  it('a fork that changes only documentation passes', () => {
    expect(decideFor(['README.md'], { ...SAME, fromFork: true }).decision).toBe('skip')
  })

  const bot = { fromFork: false, author: 'dependabot[bot]', actor: 'dependabot[bot]' }

  it('the Dependabot Actions or manifest update passes without a scan', () => {
    expect(decideFor(['.github/workflows/ci.yml', '.github/workflows/vulncheck.yml'], bot).decision).toBe('skip-dependabot')
    if (DEPENDABOT_MANIFESTS.size > 0) expect(decideFor([...DEPENDABOT_MANIFESTS], bot).decision).toBe('skip-dependabot')
    for (const f of DEPENDABOT_MANIFESTS) expect(f, 'a root file').not.toMatch(/\//)
  })

  it('Dependabot touching something else cannot be scanned', () => {
    expect(decideFor(['.github/workflows/ci.yml', '.claude/settings.json'], bot).decision).toBe('fail-no-token')
  })

  it('a person starting a run on a Dependabot pull request does not hand it the token', () => {
    for (const files of [['.github/workflows/security-scan.yml'], ['.claude/settings.json'], ...[...DEPENDABOT_MANIFESTS].map((f) => [f])]) {
      expect(decideFor(files, { ...bot, actor: 'someone' }), files[0]).toEqual({
        decision: 'fail-no-token',
        reason: 'Dependabot pull requests cannot use the scan token',
      })
    }
    expect(decideFor(['docs/README.md'], { ...bot, actor: 'someone' }).decision).toBe('skip')
  })

  it('a path that only looks like a workflow or manifest', () => {
    expect(decideFor(['.github/workflows/../../.claude/settings.json'], bot).decision).toBe('fail-no-token')
    for (const f of DEPENDABOT_MANIFESTS) expect(decideFor([`nested/${f}`], bot).decision, f).toBe('fail-no-token')
  })

  it('an exempting line is what a tampered list would add, and the base list does not have it', () => {
    const tampered = parseRules(PATHS_TEXT + '\n!**\n')
    expect(decide(tampered, ['.claude/settings.json'], SAME).decision).toBe('skip')
    expect(decideFor(['.claude/settings.json']).decision).toBe('scan')
  })
})

describe('path list', () => {
  it('globs follow .gitignore-like rules', () => {
    expect(globToRegExp('*.md').test('docs/a.md')).toBe(true)
    expect(globToRegExp('src/**').test('src/a/b.ts')).toBe(true)
    expect(globToRegExp('**/.claude/**').test('.claude/x')).toBe(true)
    expect(globToRegExp('src/*.ts').test('src/a/b.ts')).toBe(false)
    expect(globToRegExp('a.b').test('axb')).toBe(false)
    expect(globToRegExp('tsconfig*.json').test('tsconfig.app.json')).toBe(true)
  })

  it('the last matching line wins', () => {
    const rules = parseRules('!docs/**\nCLAUDE.md\n')
    expect(needsScan(rules, 'docs/CLAUDE.md')).toEqual({ scan: true, by: 'CLAUDE.md' })
    expect(needsScan(rules, 'docs/a.md')).toEqual({ scan: false, by: 'docs/**' })
  })

  it('an unusable list is refused', () => {
    expect(() => parseRules('# only comments\n')).toThrow(/no patterns/)
    expect(() => parseRules('!\n')).toThrow(/unusable/)
    expect(() => parseRules('a'.repeat(201))).toThrow(/unusable/)
  })
})

// A stamp shaped like the one plugin 0.13.1 writes (render_report.py), clean and verified.
const HEAD = 'a'.repeat(40)
const MERGE_BASE = 'c'.repeat(40)
const WANT = { head: HEAD, mergeBase: MERGE_BASE, mode: 'scan.changes', effort: 'medium' }
function stamp(edit = (s) => s) {
  const s = {
    mode: 'scan.changes',
    effort: 'medium',
    scan_prefix: '',
    scope: [],
    revision: { commit: HEAD, dirty: false, base: MERGE_BASE, merge_base: MERGE_BASE },
    run_shape: { diff_files: 6, empty_diff: false, empty_scope: false, skipped_components: [] },
    findings: { total: 0, critical: 0, high: 0, medium: 0, low: 0 },
    verification: {
      status: 'verified',
      reason: null,
      researchers_dispatched: 2,
      researchers_returned: 2,
      unreviewed_candidate_sites: 0,
      incomplete_panel_candidates: 0,
    },
  }
  return edit(s) ?? s
}
const verdictOf = (s) => verdictReport(parseStamp(JSON.stringify(s)), WANT)

describe('verdict', () => {
  const dirs = []
  afterEach(() => {
    for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true })
  })
  const tempDir = () => {
    const d = mkdtempSync(join(tmpdir(), 'security-scan-'))
    dirs.push(d)
    return d
  }

  it('a clean verified scan passes', () => {
    const { ok, text } = verdictOf(stamp())
    expect(ok).toBe(true)
    expect(text).toContain('**passed**')
    expect(text).toContain('2 of 2 researchers returned')
  })

  it('the report directory form finds the stamp', () => {
    const d = tempDir()
    mkdirSync(join(d, 'CLAUDE-SECURITY-20261221'))
    writeFileSync(join(d, 'CLAUDE-SECURITY-20261221', 'CLAUDE-SECURITY-REVISION-aaaaaaaaaaaa.json'), '{}')
    expect(findStamp(d)).toBe(join(d, 'CLAUDE-SECURITY-20261221', 'CLAUDE-SECURITY-REVISION-aaaaaaaaaaaa.json'))
  })

  it('no stamp, or two, is not a pass', () => {
    const d = tempDir()
    expect(() => findStamp(d)).toThrow(/no revision stamp/)
    for (const n of ['1', '2']) {
      mkdirSync(join(d, `CLAUDE-SECURITY-${n}`))
      writeFileSync(join(d, `CLAUDE-SECURITY-${n}`, 'CLAUDE-SECURITY-REVISION-x.json'), '{}')
    }
    expect(() => findStamp(d)).toThrow(/2 revision stamps/)
    expect(() => findStamp(join(d, 'missing'))).toThrow(/no report/)
  })

  it('a verified critical, high or medium finding fails, with counts by severity', () => {
    const high = verdictOf(stamp((s) => void Object.assign(s.findings, { total: 1, high: 1 })))
    expect(high.ok).toBe(false)
    expect(high.text).toContain('1 verified critical, high or medium finding(s)')
    expect(high.text).toContain('| 0 | 1 | 0 | 0 |')
    const critical = verdictOf(stamp((s) => void Object.assign(s.findings, { total: 1, critical: 1 })))
    expect(critical.ok).toBe(false)
  })

  it('a medium finding fails', () => {
    const r = verdictOf(stamp((s) => void Object.assign(s.findings, { total: 2, medium: 2 })))
    expect(r.ok).toBe(false)
    expect(r.text).toContain('2 verified critical, high or medium finding(s)')
    expect(r.text).toContain('| 0 | 0 | 2 | 0 |')
  })

  it('only low findings pass, and are counted', () => {
    const r = verdictOf(stamp((s) => void Object.assign(s.findings, { total: 3, low: 3 })))
    expect(r.ok).toBe(true)
    expect(r.text).toContain('| 0 | 0 | 0 | 3 |')
  })

  it('an unverified scan, or a researcher that did not return, fails', () => {
    const unverified = verdictOf(stamp((s) => void Object.assign(s.verification, { status: 'unverified', reason: 'no vote record' })))
    expect(unverified.ok).toBe(false)
    expect(unverified.text).toContain('verification status is `unverified` (`no vote record`)')
    const lost = verdictOf(stamp((s) => void (s.verification.researchers_returned = 1)))
    expect(lost.ok).toBe(false)
    expect(lost.text).toContain('1 of 2 researchers returned')
    expect(verdictOf(stamp((s) => void (s.verification.researchers_dispatched = 0))).ok).toBe(false)
  })

  it('a stamp it cannot trust fails', () => {
    expect(() => parseStamp('not json')).toThrow(/not valid JSON/)
    expect(() => parseStamp('[]')).toThrow(/not valid JSON/)
    expect(() => parseStamp(' '.repeat((1 << 20) + 1))).toThrow(/too large/)
    expect(() => parseStamp(JSON.stringify(stamp((s) => void delete s.findings.high)))).toThrow(/no finding counts/)
    expect(() => parseStamp(JSON.stringify(stamp((s) => void delete s.verification.researchers_returned)))).toThrow(/no verification/)
    for (const bad of [-1, 1.5, '0', 2 ** 25]) {
      expect(() => parseStamp(JSON.stringify(stamp((s) => void (s.findings.low = bad)))), String(bad)).toThrow(/out of range/)
    }
    expect(verdictOf(stamp((s) => void Object.assign(s.findings, { total: 0, high: 1, medium: -0 }))).ok).toBe(false)
  })

  it('counts that do not add up fail', () => {
    const r = verdictOf(stamp((s) => void (s.findings.total = 3)))
    expect(r.ok).toBe(false)
    expect(r.text).toContain('the finding counts do not add up')
  })

  it('a scan that covered less than the whole change fails', () => {
    const cases = {
      prefix: (s) => void (s.scan_prefix = 'src/'),
      'empty scope': (s) => void (s.run_shape.empty_scope = true),
      skipped: (s) => void (s.run_shape.skipped_components = [{ name: 'db' }]),
      unreviewed: (s) => void (s.verification.unreviewed_candidate_sites = 1),
      incomplete: (s) => void (s.verification.incomplete_panel_candidates = 2),
    }
    for (const [name, edit] of Object.entries(cases)) expect(verdictOf(stamp(edit)).ok, name).toBe(false)
  })

  it('a stamp missing any one coverage field fails', () => {
    const cases = [
      (s) => void delete s.scan_prefix,
      (s) => void delete s.run_shape.skipped_components,
      (s) => void (s.run_shape.skipped_components = null),
      (s) => void delete s.run_shape.empty_scope,
      (s) => void delete s.verification.unreviewed_candidate_sites,
      (s) => void delete s.verification.incomplete_panel_candidates,
    ]
    for (const edit of cases) {
      const r = judge(parseStamp(JSON.stringify(stamp(edit))), WANT)
      expect(r).toEqual({ ok: false, why: 'the stamp does not say what the scan covered' })
    }
  })

  it('a high finding that predates the change still fails, and the summary says so', () => {
    const r = verdictOf(stamp((s) => void Object.assign(s.findings, { total: 1, high: 1, older_than_the_change: 1 })))
    expect(r.ok).toBe(false)
    expect(r.text).toContain('1 of these finding(s) predate this change')
  })

  it('text from the scan cannot add Markdown or lines to the summary', () => {
    const reason = '[x](https://evil.example)\n`code` <b>' + 'z'.repeat(300)
    const r = verdictOf(stamp((s) => void Object.assign(s.verification, { status: 'unverified', reason })))
    const line = r.text.split('\n').find((l) => l.startsWith('Result:'))
    expect(line).not.toMatch(/[[\]<>]/)
    // The scan's text sits whole inside code spans, where GitHub makes no link of a URL.
    expect(line).toContain('`unverified` (`?x?(https://evil.example)??code? ?b?')
    expect(line.match(/`/g)).toHaveLength(4)
    expect(r.text).not.toContain('\n`code`')
    expect(printable('a'.repeat(200))).toBe('a'.repeat(160) + '...')
    expect(printable('é\u202e')).toBe('??')
  })

  it('a stamp for this pull request head is judged on its findings', () => {
    expect(judge(parseStamp(JSON.stringify(stamp())), { ...WANT, head: HEAD.toUpperCase() }).ok).toBe(true)
  })

  it('a stamp for another commit fails', () => {
    const r = verdictOf(stamp((s) => void (s.revision.commit = 'b'.repeat(40))))
    expect(r.ok).toBe(false)
    expect(r.text).toContain('the stamp is for a different commit than the pull request head')
    expect(verdictOf(stamp((s) => void (s.revision = null))).ok).toBe(false)
  })

  it('a scan of less than the pull request range fails', () => {
    const lastCommit = verdictOf(stamp((s) => void (s.revision.merge_base = 'd'.repeat(40))))
    expect(lastCommit.ok).toBe(false)
    expect(lastCommit.text).toContain("the scan was not of the pull request's whole range")
    expect(verdictOf(stamp((s) => void delete s.revision.merge_base)).ok).toBe(false)
  })

  it('a scan limited to some paths fails', () => {
    const scoped = verdictOf(stamp((s) => void (s.scope = ['docs'])))
    expect(scoped.ok).toBe(false)
    expect(scoped.text).toContain('the scan was limited to some paths')
    expect(verdictOf(stamp((s) => void delete s.scope)).ok).toBe(false)
  })

  const cli = (args, input) =>
    spawnSync(process.execPath, [join(ROOT, '.github/security-scan.mjs'), ...args], { input, encoding: 'utf8' })

  it('verdict refuses a missing or malformed expectation', () => {
    const full = ['--head', HEAD, '--merge-base', MERGE_BASE, '--mode', 'scan.changes', '--effort', 'medium']
    for (const drop of ['--head', '--merge-base', '--mode', '--effort']) {
      const i = full.indexOf(drop)
      const r = cli(['verdict', ...full.slice(0, i), ...full.slice(i + 2), '.'])
      expect(r.status, drop).toBe(2)
      expect(r.stderr).toContain('are all required')
    }
    expect(cli(['verdict', ...full.slice(0, 1), 'main', ...full.slice(2), '.']).stderr).toContain('--head is not a full commit id')
  })

  it('the command line still acts when run through a symlink', () => {
    const d = tempDir()
    const link = join(d, 'gate.mjs')
    try {
      symlinkSync(join(ROOT, '.github/security-scan.mjs'), link)
    } catch (e) {
      // Windows without Developer Mode cannot make symlinks; the check still runs on Linux in CI.
      if (e.code === 'EPERM' && process.platform === 'win32') return
      throw e
    }
    const r = spawnSync(process.execPath, [link, 'verdict', '--head', HEAD, '--merge-base', MERGE_BASE, '--mode', 'scan.changes', '--effort', 'medium', d], { encoding: 'utf8' })
    expect(r.status).toBe(1)
    expect(r.stdout).toContain('the scan wrote no revision stamp')
  })

  it('the command line passes a clean stamp and fails a missing one', () => {
    const d = tempDir()
    const file = join(d, 'stamp.json')
    writeFileSync(file, JSON.stringify(stamp()))
    const want = ['--head', HEAD, '--merge-base', MERGE_BASE, '--mode', 'scan.changes', '--effort', 'medium']
    const pass = cli(['verdict', ...want, file])
    expect(pass.status).toBe(0)
    expect(pass.stdout).toContain('**passed**')
    const none = cli(['verdict', ...want, d])
    expect(none.status).toBe(1)
    expect(none.stdout).toContain('the scan wrote no revision stamp')
  })

  it('the decide command prints only the two lines', () => {
    const r = cli(['decide', '--paths', join(ROOT, '.github/security-scan-paths.txt'), '--repo', 'Owner/Repo', '--head-repo', 'owner/repo', '--author', 'someone', '--actor', 'someone'], 'docs/a\nb.md\0.github/workflows/ci.yml\0')
    expect(r.status).toBe(0)
    expect(r.stdout).toBe('decision=scan\nreason=a changed file matches .github/**\n')
  })

  it('the wrong mode or effort fails', () => {
    expect(verdictOf(stamp((s) => void (s.mode = 'scan.full'))).text).toContain('not from a scan.changes scan')
    expect(verdictOf(stamp((s) => void (s.effort = 'low'))).text).toContain('not from a scan at medium effort')
  })

  it('a scan of no changed file fails', () => {
    for (const edit of [(s) => void (s.run_shape.diff_files = 0), (s) => void (s.run_shape.empty_diff = true), (s) => void delete s.run_shape.diff_files]) {
      expect(verdictOf(stamp(edit)).text).toContain('the scan covered no changed file')
    }
  })
})

describe('workflow', () => {
  const step = (name) => {
    const start = WORKFLOW.indexOf(`- name: ${name}\n`)
    expect(start, name).toBeGreaterThan(-1)
    const next = WORKFLOW.indexOf('\n      - ', start + 1)
    return WORKFLOW.slice(start, next === -1 ? undefined : next)
  }

  it('the job named Security scan always reports, and the tests run in their own job', () => {
    expect(WORKFLOW.match(/^ {2}[a-z-]+:\n/gm)).toEqual(['  scan:\n', '  tests:\n'])
    expect(WORKFLOW).toContain('    name: Security scan\n')
    expect(WORKFLOW).toContain('    name: Security scan tests\n')
    expect(WORKFLOW).not.toMatch(/^\s+paths:/m)
  })

  it('a new push cancels the running scan', () => {
    expect(WORKFLOW).toContain('group: security-scan-${{ github.event.pull_request.number }}\n  cancel-in-progress: true')
  })

  it('a moved file lists its old path as well, and file names stay whole', () => {
    expect(step('Decide whether to scan')).toContain('diff --ignore-submodules=none --name-only --no-renames -z "$BASE_SHA...$HEAD_SHA"')
  })

  it('the job stops after 45 minutes', () => {
    expect(WORKFLOW).toContain('    timeout-minutes: 45\n')
  })

  it('the scan covers the pull request at medium effort, from its head commit', () => {
    expect(WORKFLOW).toContain('ref: ${{ github.event.pull_request.head.sha }}\n          fetch-depth: 0')
    expect(step('Claude Security change scan')).toContain('(--base ${{ github.event.pull_request.base.sha }}) at medium effort')
  })

  it('the only trigger is pull_request, into main', () => {
    expect(WORKFLOW).toMatch(/^on:\n {2}pull_request:\n/m)
    const code = WORKFLOW.split('\n').filter((l) => !l.trim().startsWith('#')).join('\n')
    expect(code).not.toMatch(/pull_request_target|workflow_run|workflow_dispatch|schedule:|push:/)
  })

  it('the check runs only for pull requests into the default branch', () => {
    expect(WORKFLOW).toMatch(/^ {4}branches: \[[^\],*]+\]\n/m)
  })

  it('permissions are contents: read everywhere, plus pull-requests: read for the scan job only', () => {
    expect(WORKFLOW).toContain('\npermissions:\n  contents: read\n\nconcurrency:')
    expect(WORKFLOW).toContain('    name: Security scan\n    runs-on: ubuntu-latest\n    timeout-minutes: 45\n    permissions:\n      contents: read\n      pull-requests: read\n    defaults:\n')
    expect(WORKFLOW.match(/^\s*["']?permissions["']?\s*:/gm)).toHaveLength(2)
    expect(WORKFLOW.match(/["']?pull-requests["']?\s*:/g)).toHaveLength(1)
    expect(WORKFLOW).not.toMatch(/:\s*['"]?write/)
  })

  it('every action and the marketplace are pinned to a full commit', () => {
    const uses = [...WORKFLOW.matchAll(/uses: (\S+)/g)].map((m) => m[1])
    expect(uses.length).toBeGreaterThanOrEqual(4)
    for (const u of uses) expect(u, u).toMatch(/@[0-9a-f]{40}$/)
    expect(WORKFLOW).toMatch(/anthropics\/claude-code-action@[0-9a-f]{40} # v\d+\.\d+\.\d+/)
    expect(step('Fetch the pinned plugin marketplace')).toMatch(/checkout --quiet [0-9a-f]{40}\n/)
  })

  it('the token appears once, in the scan step, and pull request text is never spliced into a script', () => {
    expect(WORKFLOW.match(/secrets\.CLAUDE_CODE_OAUTH_TOKEN/g)).toHaveLength(1)
    expect(step('Claude Security change scan')).toContain('secrets.CLAUDE_CODE_OAUTH_TOKEN')
    const runs = [...WORKFLOW.matchAll(/ run: \|\n((?: {10}.*\n|\n)+)/g)].map((m) => m[1])
    expect(runs.length).toBeGreaterThanOrEqual(6)
    for (const r of runs) expect(r).not.toContain('${{')
  })

  it('a planted report is refused and deleted before the scan', () => {
    const planted = step('Refuse a report that is already in the checkout')
    expect(planted).toContain("compgen -G 'CLAUDE-SECURITY-*'")
    expect(planted).toContain('rm -rf -- CLAUDE-SECURITY-*')
    expect(WORKFLOW.indexOf('- name: Refuse a report')).toBeLessThan(WORKFLOW.indexOf('- name: Claude Security change scan'))
  })

  it('the report is uploaded even when the job fails, and only from a private repository', () => {
    const upload = step('Upload the scan report')
    expect(upload).toContain("if: always() && steps.decide.outputs.decision == 'scan' && steps.visibility.outputs.private == 'true'\n")
    // Read live, since a re-run reuses the event payload's visibility.
    const visibility = step('Check the repository is still private')
    expect(visibility).toContain('private=$(gh api "repos/$REPO" --jq .private 2> /dev/null) || private=unknown')
    expect(visibility).toContain('[ "$private" = true ] || private=false')
    expect(WORKFLOW).not.toContain('github.event.repository.private')
    expect(upload).toContain('name: claude-security-report')
    expect(upload).toContain('retention-days: 14')
  })

  it('the gate program and path list come from the base commit', () => {
    const gate = step('Take the gate from the base commit')
    expect(gate).toContain('git show "$BASE_SHA:.github/security-scan.mjs"')
    expect(gate).toContain('git show "$BASE_SHA:.github/security-scan-paths.txt"')
    expect(step('Decide whether to scan')).toContain('"$NODE" "$RUNNER_TEMP/gate/security-scan.mjs" decide')
    expect(step('Decide whether to scan')).toContain('--paths "$RUNNER_TEMP/gate/security-scan-paths.txt"')
  })

  it('before the base has the gate, the change runs its own copy and says so', () => {
    expect(step('Take the gate from the base commit')).toContain('ran its own copy of it')
  })

  it('the program imports only Node built-ins', () => {
    const imports = [...PROGRAM.matchAll(/^import .* from '([^']+)'/gm)].map((m) => m[1])
    expect(imports.length).toBeGreaterThan(0)
    for (const i of imports) expect(i).toMatch(/^node:/)
    expect(PROGRAM).not.toMatch(/\bimport\(|\brequire\(/)
  })

  it('a missing base commit stops the job', () => {
    expect(step('Take the gate from the base commit')).toContain('if ! git cat-file -e "$BASE_SHA^{commit}"; then')
  })

  it('a base with only one gate file stops the job', () => {
    expect(step('Take the gate from the base commit')).toContain('if [ "$have" -eq 1 ]; then')
  })

  it('the verdict takes the program again from the commit', () => {
    const verdict = step('Verdict')
    expect(verdict).toContain('git --no-replace-objects show "$ref:.github/security-scan.mjs"')
    expect(verdict).toContain('verdict --head "$HEAD_SHA" --merge-base "$MERGE_BASE" \\\n            --mode scan.changes --effort medium .')
    expect(verdict).toContain('"$NODE" "$RUNNER_TEMP/verdict-gate/security-scan.mjs"')
  })

  it('the merge base is taken before the scan runs', () => {
    expect(step('Decide whether to scan')).toContain('echo "merge_base=$(git --no-replace-objects merge-base "$BASE_SHA" "$HEAD_SHA")"')
    expect(WORKFLOW.indexOf('- name: Decide whether to scan')).toBeLessThan(WORKFLOW.indexOf('- name: Claude Security change scan'))
  })

  it('a run that made no decision, or a scan with no passing verdict, fails', () => {
    const check = step('Check the gate decided')
    expect(check).toContain('if: always()\n')
    expect(check).toContain('DECISION: ${{ steps.decide.outputs.decision }}')
    expect(check).toContain('VERDICT: ${{ steps.verdict.outcome }}')
    expect(check).toContain('skip|skip-dependabot|fail-no-token) ;;')
    expect(check).toContain('PASSED: ${{ steps.verdict.outputs.passed }}')
    expect(check).toContain('if [ "$VERDICT" != success ] || [ "$PASSED" != true ]; then')
    expect(check.match(/exit 1/g)).toHaveLength(2)
    expect(step('Verdict')).toContain('        id: verdict\n')
    expect(step('Verdict')).toContain('rm -rf -- "$RUNNER_TEMP/verdict.md"')
    // The pass is a step output set only when the program exited 0 and said passed, not a file the scan
    // agent could reach. This does not stop a subverted scan, which could also forge the stamp.
    const verdict = step('Verdict')
    expect(verdict).toContain('. > "$RUNNER_TEMP/verdict.md" || status=$?')
    expect(verdict).toContain(`if [ "$status" -eq 0 ] && grep -q '^Result: \\*\\*passed\\*\\*' "$RUNNER_TEMP/verdict.md"; then`)
    expect(verdict).toContain('echo "passed=true" >> "$GITHUB_OUTPUT"')
    expect(verdict).toContain('exit "$status"')
  })

  it('only an empty list from a trusted diff is passed on as no change', () => {
    const decideStep = step('Decide whether to scan')
    expect(decideStep).toContain('[ -s "$RUNNER_TEMP/changed.z" ] || empty_diff=(--empty-diff)')
    expect(decideStep).toContain('decide "${empty_diff[@]}"')
    expect(decideStep).toContain('merge-base --all "$BASE_SHA" "$HEAD_SHA" | wc -l) || bases=0')
    expect(decideStep).toContain('if [ "$bases" -eq 1 ] && git --no-replace-objects diff --ignore-submodules=none --name-only --no-renames -z "$BASE_SHA...$HEAD_SHA"')
  })

  it('a debug re-run cannot make the action print the full output', () => {
    expect(step('Claude Security change scan')).toContain('ACTIONS_STEP_DEBUG: "false"\n')
  })

  it('setup-node caches nothing on either runner', () => {
    expect(WORKFLOW.match(/package-manager-cache: false\n/g)).toHaveLength(2)
    expect(WORKFLOW.match(/uses: actions\/setup-node@/g)).toHaveLength(2)
  })

  it('the tests job holds no secret', () => {
    const tests = WORKFLOW.slice(WORKFLOW.indexOf('\n  tests:\n'))
    expect(tests).not.toContain('secrets.')
    expect(tests).toContain('run: node --test .github/security-scan.test.mjs')
  })

  it('the token is kept out of the scan agent\'s commands', () => {
    const scan = step('Claude Security change scan')
    expect(scan).toContain('env:\n          CLAUDE_CODE_SUBPROCESS_ENV_SCRUB: "1"\n')
    const iso = step('Install subprocess isolation')
    expect(iso).toContain('apt-get install -y --no-install-recommends bubblewrap socat')
    expect(iso).toContain('command -v bwrap > /dev/null')
    expect(iso).toContain('bwrap --unshare-user --unshare-pid --ro-bind / / --dev /dev --proc /proc true')
    expect(scan).toContain('--disallowedTools "Read(//proc/**)"')
    expect(iso).not.toContain('continue-on-error')
    expect(WORKFLOW.indexOf('- name: Install subprocess isolation')).toBeLessThan(WORKFLOW.indexOf('- name: Claude Security change scan'))
  })

  it('a failing verdict fails the job (bash with pipefail around tee)', () => {
    expect(WORKFLOW).toContain('    defaults:\n      run:\n')
    expect(WORKFLOW).toMatch(/ {8}shell: bash\n/)
  })
})
