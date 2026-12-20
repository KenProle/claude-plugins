// `npm run test:asvs-coverage`: keeps docs/security/asvs.md and the security suite honest (SEC-1, SEC-2).
//   1. every ASVS 5.0.0 requirement up to the target level is in the matrix once, none above it or unknown (SEC-1.1);
//   2. every status has its proof (SEC-1.2);
//   3. every `automated` / `automated-local` row has a test tagged @asvs-<id> in the local suite or the
//      weekly production run, and every tag names such a row (SEC-2.1, SEC-2.2);
//   4. the suite has no skipped, expected-to-fail or fixme tests (SEC-2.3);
//   5. no template marker from the asvs plugin (TODO plus the plugin name in parentheses) is left in the harness, the matrix or the workflows.
// The checks are plain functions so scripts/asvs-coverage.test.mjs can prove them with small fixtures.
import { spawnSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { childEnv, PRODUCTION_SPEC_FILES } from './production-target.mjs'

const ROOT = fileURLToPath(new URL('..', import.meta.url))

/** The ASVS level this project targets (ADR): 1 or 2. The matrix holds every requirement up to it. */
// TODO(asvs): set the level the project's ADR picked, and STATUSES below if its matrix differs.
export const TARGET_LEVEL = 2

export const STATUSES = ['automated', 'automated-local', 'pgTAP', 'unit', 'manual', 'N/A', 'gap']
const TESTED = new Set(['automated', 'automated-local'])

/** Rows of every table in the matrix: | [3.4.3](link) (L2) | label | status | proof | */
export function parseMatrix(markdown) {
  const rows = []
  for (const line of markdown.split(/\r?\n/)) {
    if (!line.startsWith('|')) continue
    // A pipe inside a cell is written \| in the markdown.
    const cells = line
      .replace(/\\\|/g, '\u0000')
      .replace(/^\||\|\s*$/g, '')
      .split('|')
      .map((c) => c.replaceAll('\u0000', '|').trim())
    const m = /^\[?(\d+\.\d+\.\d+)\]?(?:\([^)]*\))?\s*\(L([123])\)$/.exec(cells[0] ?? '')
    if (!m) continue
    rows.push({ id: m[1], level: Number(m[2]), label: cells[1] ?? '', status: cells[2] ?? '', proof: cells.slice(3).join('|').trim() })
  }
  return rows
}

/** SEC-1.1: the matrix and the list of ids and levels agree. Returns problem strings. */
export function checkIds(rows, levels, target = TARGET_LEVEL) {
  const problems = []
  const seen = new Map()
  for (const r of rows) seen.set(r.id, (seen.get(r.id) ?? 0) + 1)
  for (const [id, n] of seen) if (n > 1) problems.push(`${id} appears ${n} times in the matrix`)
  for (const [id, level] of Object.entries(levels)) {
    if (level <= target && !seen.has(id)) problems.push(`${id} (Level ${level}) is missing from the matrix`)
  }
  for (const r of rows) {
    const level = levels[r.id]
    if (level === undefined) problems.push(`${r.id} is not an ASVS 5.0.0 requirement`)
    else if (level > target) problems.push(`${r.id} is Level ${level}, outside the target`)
    else if (level !== r.level) problems.push(`${r.id} is marked L${r.level} but is Level ${level} in the standard`)
  }
  return problems
}

/** Paths written in backticks in a proof cell. */
function pathsIn(proof) {
  return [...proof.matchAll(/`([^`\s]+\/[^`\s]+)`/g)].map((m) => m[1].replace(/:\d+$/, ''))
}

/** SEC-1.2: each status has what it needs. `fileExists` is injected for the tests. */
export function checkProofs(rows, fileExists) {
  const problems = []
  for (const r of rows) {
    const where = `${r.id} (${r.status})`
    if (!STATUSES.includes(r.status)) {
      problems.push(`${r.id} has an unknown status "${r.status}"`)
      continue
    }
    if (!r.label) problems.push(`${r.id} has no label`)
    if (!r.proof) {
      problems.push(`${where} has no proof`)
      continue
    }
    if (r.status === 'N/A' && r.proof.length < 20) problems.push(`${where} needs a reason a reader can check`)
    if (r.status === 'manual' && !/\b(check|read|open|run|confirm|look|compare|review)\b/i.test(r.proof)) problems.push(`${where} must say what to check`)
    if (r.status === 'gap' && !/#\d+|github\.com\/[^\s)]+\/issues\/\d+/i.test(r.proof)) problems.push(`${where} must link an issue`)
    if (r.status === 'pgTAP' || r.status === 'unit') {
      const paths = pathsIn(r.proof)
      if (paths.length === 0) problems.push(`${where} must name a test file`)
      for (const p of paths) if (!fileExists(p)) problems.push(`${where} names ${p}, which does not exist`)
    }
    if (TESTED.has(r.status) && !/SEC-\d+|`[^`]+\.(ts|mjs)`/.test(r.proof)) problems.push(`${where} must name the SEC scenario or test file`)
  }
  return problems
}

/** SEC-2.1 and SEC-2.2. `tests` are { title, file, tags: ['asvs-3.4.1', ...] }. */
export function checkTags(rows, tests) {
  const problems = []
  const status = new Map(rows.map((r) => [r.id, r.status]))
  const tagged = new Map()
  for (const t of tests) {
    for (const tag of t.tags) {
      const m = /^@?asvs-(\d+\.\d+\.\d+)$/.exec(tag)
      if (!m) continue
      const id = m[1]
      if (!TESTED.has(status.get(id))) problems.push(`test "${t.title}" carries @asvs-${id}, but its row is ${status.get(id) ?? 'missing'}, not automated or automated-local`)
      tagged.set(id, (tagged.get(id) ?? 0) + 1)
    }
  }
  for (const r of rows) {
    if (TESTED.has(r.status) && !tagged.has(r.id)) problems.push(`${r.id} is ${r.status}, but no test carries @asvs-${r.id}`)
  }
  return problems
}

/** SEC-2.3: tests marked skip, fail or fixme (as Playwright reports them). */
export function checkSkipped(tests) {
  return tests
    .filter((t) => t.expectedStatus === 'skipped' || t.expectedStatus === 'failed' || t.annotations.some((a) => ['skip', 'fixme', 'fail', 'slow-skip'].includes(a)))
    .map((t) => `test "${t.title}" in ${t.file} is marked skip, fail or fixme`)
}

/**
 * Source-level backstop for SEC-2.3: a skip, fail or fixme call anywhere in a spec file, including the
 * ones made while a test runs (`testInfo.skip()`, `test.info().fixme()`), which a listing can't see.
 */
export function findSkipCalls(file, source) {
  return [...source.matchAll(/\b(?:test|it|describe|testInfo|info\(\))\s*\.\s*(skip|fail|fixme)\b/g)].map((m) => `${file} calls .${m[1]}`)
}

/**
 * SEC-10.5: code in a file the production run loads that would run outside the guard: a worker-level
 * hook, a worker-scoped fixture, or Playwright's own `test` in place of the guarded one. A backstop
 * for the runtime refusal in support/test.ts, which also catches aliases and helper modules.
 */
export function findProductionHooks(file, source) {
  const name = file.split('/').pop()
  if (!PRODUCTION_SPEC_FILES.includes(name)) return []
  const outside = `which runs outside the @prod-safe guard; the production run loads this file`
  return [
    ...[...source.matchAll(/\b(beforeAll|afterAll)\b/g)].map((m) => `${file} uses ${m[1]}, ${outside}`),
    ...(/scope\s*:\s*['"]worker['"]/.test(source) ? [`${file} declares a worker-scoped fixture, ${outside}`] : []),
    ...(/from\s+['"]@playwright\/test['"]/.test(source) ? [`${file} imports @playwright/test directly; production specs use the guarded test from ./support/test.ts`] : []),
  ]
}

function collectTests(suite, out = []) {
  for (const spec of suite.specs ?? []) {
    for (const t of spec.tests ?? []) {
      out.push({ title: spec.title, file: spec.file, tags: spec.tags ?? [], expectedStatus: t.expectedStatus, annotations: (t.annotations ?? []).map((a) => a.type) })
    }
  }
  for (const s of suite.suites ?? []) collectTests(s, out)
  return out
}

function listProject(args, env) {
  const r = spawnSync('npx', ['--no', '--', 'playwright', 'test', '--list', '--reporter=json', ...args], { encoding: 'utf8', env, shell: process.platform === 'win32', maxBuffer: 64 * 1024 * 1024 })
  if (r.status !== 0) throw new Error(`playwright test --list ${args.join(' ')} failed:\n${r.stderr || r.stdout}`)
  const report = JSON.parse(r.stdout)
  return (report.suites ?? []).flatMap((s) => collectTests(s))
}

function listTests() {
  // `--list` only loads the spec files; nothing runs and nothing is contacted. The files read the
  // stack's address at load time, so give them placeholders.
  const local = listProject(['--project=security'], { ...process.env, SUPABASE_URL: 'http://127.0.0.1:54321', SUPABASE_PUBLISHABLE_KEY: 'listing-only', SUPABASE_SERVICE_ROLE_KEY: 'listing-only' })
  // The production run (SEC-11) loads only @prod-safe tests; its config refuses a secret in the
  // environment, so it is listed with only paths and made-up public values.
  const placeholders = { appOrigin: 'https://listing-only.invalid', supabaseUrl: 'https://aaaaaaaaaaaaaaaaaaaa.supabase.co', publishableKey: 'sb_publishable_listing_only' }
  // Listing contacts nothing, so it gets no proxy settings: a proxy URL with credentials in it would
  // trip the production config's secret check.
  const listingEnv = childEnv(process.env, placeholders)
  for (const name of ['HTTPS_PROXY', 'HTTP_PROXY', 'NO_PROXY', 'https_proxy', 'http_proxy', 'no_proxy']) delete listingEnv[name]
  const production = listProject(['--config', 'playwright.production.config.ts'], listingEnv)
  // A test that both projects run is the same test: keep one entry per file and title.
  const seen = new Set()
  return [...local, ...production].filter((t) => {
    const key = `${t.file}|${t.title}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

/** Built so this file does not match its own search. */
const TEMPLATE_MARKER = ['TODO', '(asvs)'].join('')

/** Check 5: lines still holding a TODO marker naming the asvs plugin, or a double-brace placeholder (capital letters) from the plugin's templates, each named by file and line. */
export function findTemplateTodos(file, source) {
  return source
    .split(/\r?\n/)
    .flatMap((line, i) => (line.includes(TEMPLATE_MARKER) || /\{\{[A-Z_]+\}\}/.test(line) ? [`${file}:${i + 1} still has a template marker to fill in`] : []))
}

/** The files the harness is made of, as [repository path, text]. */
function harnessSources() {
  const out = []
  const walk = (rel) => {
    const full = join(ROOT, rel)
    if (!existsSync(full)) return
    for (const e of readdirSync(full, { withFileTypes: true })) {
      const path = `${rel}/${e.name}`
      if (e.isDirectory()) {
        if (e.name !== '.auth' && e.name !== 'node_modules') walk(path)
      } else if (/\.(ts|mts|mjs|js|json|ya?ml|md)$/.test(e.name)) out.push([path, readFileSync(join(ROOT, path), 'utf8')])
    }
  }
  for (const dir of ['e2e/security', 'scripts', '.github/workflows', 'docs/security', 'openspec/specs/security-verification']) walk(dir)
  // An open OpenSpec change that carries the security-verification spec (archived ones are history).
  const changes = join(ROOT, 'openspec', 'changes')
  if (existsSync(changes)) {
    for (const e of readdirSync(changes, { withFileTypes: true })) {
      if (e.isDirectory() && e.name !== 'archive') walk(`openspec/changes/${e.name}/specs/security-verification`)
    }
  }
  for (const f of readdirSync(ROOT)) if (/^playwright.*\.config\.ts$/.test(f)) out.push([f, readFileSync(join(ROOT, f), 'utf8')])
  return out
}

/** Every spec file under e2e/security, in subfolders too. */
function specSources() {
  return harnessSources().filter(([f]) => f.startsWith('e2e/security/') && f.endsWith('.spec.ts'))
}

function main() {
  const matrix = readFileSync(join(ROOT, 'docs', 'security', 'asvs.md'), 'utf8')
  const levels = JSON.parse(readFileSync(join(ROOT, 'docs', 'security', 'asvs-5.0.0-ids.json'), 'utf8')).levels
  const rows = parseMatrix(matrix)
  const tests = listTests()
  const problems = [
    ...checkIds(rows, levels),
    ...checkProofs(rows, (p) => existsSync(join(ROOT, p))),
    ...checkTags(rows, tests),
    ...checkSkipped(tests),
    ...specSources().flatMap(([f, src]) => findSkipCalls(f, src)),
    ...specSources().flatMap(([f, src]) => findProductionHooks(f, src)),
    ...harnessSources().flatMap(([f, src]) => findTemplateTodos(f, src)),
  ]
  if (problems.length) {
    console.error(`ASVS coverage check failed (${problems.length}):`)
    for (const p of problems) console.error(`  - ${p}`)
    process.exit(1)
  }
  const count = (s) => rows.filter((r) => r.status === s).length
  console.log(`ASVS coverage check passed: ${rows.length} requirements; ` + STATUSES.map((s) => `${count(s)} ${s}`).join(', ') + `; ${tests.length} security tests listed.`)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main()
