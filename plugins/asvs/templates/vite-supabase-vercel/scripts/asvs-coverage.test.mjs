// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { checkIds, checkProofs, checkSkipped, checkTags, findProductionHooks, findSkipCalls, findTemplateTodos, parseMatrix } from './asvs-coverage.mjs'

const row = (id, status, proof = 'SEC-3.1 in `e2e/security/served.spec.ts`', level = 2) => ({ id, level, label: 'a label', status, proof })

describe('parseMatrix', () => {
  it('SEC-1.1 reads id, level, label, status and proof from table rows and skips other lines', () => {
    const md = [
      '## V3.4 Headers',
      '| ASVS | Requirement | Status | Proof |',
      '|---|---|---|---|',
      '| [3.4.1](https://example.test/x) (L1) | HSTS on every response | manual | Check the response headers of production. |',
      '| 13.4.4 (L2) | TRACE refused | automated-local | SEC-3.4 |',
    ].join('\n')
    expect(parseMatrix(md)).toEqual([
      { id: '3.4.1', level: 1, label: 'HSTS on every response', status: 'manual', proof: 'Check the response headers of production.' },
      { id: '13.4.4', level: 2, label: 'TRACE refused', status: 'automated-local', proof: 'SEC-3.4' },
    ])
  })
})

describe('parseMatrix escapes', () => {
  it('SEC-1.1 keeps an escaped pipe inside a cell', () => {
    const md = '| 1.1.1 (L2) | label | N/A | Check: `grep -rnE "a\\|b" src` finds nothing. |'
    expect(parseMatrix(md)[0].proof).toBe('Check: `grep -rnE "a|b" src` finds nothing.')
  })
})

describe('matrix against the ASVS id list', () => {
  const levels = { '1.1.1': 2, '1.2.1': 1, '1.2.2': 3 }

  it('SEC-1.1 passes when every Level 1 and 2 id appears once and no Level 3 id does', () => {
    expect(checkIds([row('1.1.1', 'manual'), row('1.2.1', 'manual', undefined, 1)], levels)).toEqual([])
  })

  it('SEC-1.1 names a missing Level 2 requirement', () => {
    expect(checkIds([row('1.2.1', 'manual', undefined, 1)], levels)).toEqual(['1.1.1 (Level 2) is missing from the matrix'])
  })

  it('SEC-1.1 names a Level 3 row, an unknown id, a duplicate and a wrong level', () => {
    const problems = checkIds([row('1.1.1', 'manual'), row('1.1.1', 'manual'), row('1.2.1', 'manual', undefined, 2), row('1.2.2', 'manual', undefined, 3), row('9.9.9', 'manual')], levels)
    expect(problems).toEqual(
      expect.arrayContaining([
        '1.1.1 appears 2 times in the matrix',
        '1.2.2 is Level 3, outside the target',
        '9.9.9 is not an ASVS 5.0.0 requirement',
        '1.2.1 is marked L2 but is Level 1 in the standard',
      ]),
    )
  })
})

describe('proofs', () => {
  const exists = (p) => p === 'supabase/tests/02_access_test.sql'

  it('SEC-1.2 accepts a row of each status with its proof', () => {
    const rows = [
      row('1.1.1', 'N/A', 'The app renders no server-side templates: the app is static files.'),
      row('1.1.2', 'manual', 'Check the Supabase dashboard: Authentication, then URL configuration.'),
      row('1.2.1', 'gap', 'Open: #83'),
      row('1.2.3', 'pgTAP', '`supabase/tests/02_access_test.sql`'),
      row('1.2.4', 'automated', 'SEC-4.1'),
    ]
    expect(checkProofs(rows, exists)).toEqual([])
  })

  it('SEC-1.2 names an N/A row with no reason, a manual row with no check and a gap with no issue', () => {
    const problems = checkProofs([row('1.1.1', 'N/A', 'n/a'), row('1.1.2', 'manual', 'It is fine.'), row('1.2.1', 'gap', 'Not done yet.')], exists)
    expect(problems).toEqual([
      '1.1.1 (N/A) needs a reason a reader can check',
      '1.1.2 (manual) must say what to check',
      '1.2.1 (gap) must link an issue',
    ])
  })

  it('SEC-1.2 names a pgTAP or unit row whose test file does not exist', () => {
    const problems = checkProofs([row('1.1.1', 'pgTAP', '`supabase/tests/99_missing_test.sql`'), row('1.1.2', 'unit', 'The money tests.')], exists)
    expect(problems).toEqual([
      '1.1.1 (pgTAP) names supabase/tests/99_missing_test.sql, which does not exist',
      '1.1.2 (unit) must name a test file',
    ])
  })

  it('SEC-1.2 names an empty proof and an unknown status', () => {
    expect(checkProofs([row('1.1.1', 'manual', ''), row('1.1.2', 'sometimes')], exists)).toEqual(['1.1.1 (manual) has no proof', '1.1.2 has an unknown status "sometimes"'])
  })
})

describe('tags', () => {
  const test = (title, ...tags) => ({ title, file: 'e2e/security/x.spec.ts', tags })

  it('SEC-2.1 fails an automated row that no test carries', () => {
    expect(checkTags([row('3.4.1', 'automated')], [test('SEC-3.1 other', 'asvs-3.4.2')])).toEqual([
      'test "SEC-3.1 other" carries @asvs-3.4.2, but its row is missing, not automated or automated-local',
      '3.4.1 is automated, but no test carries @asvs-3.4.1',
    ])
  })

  it('SEC-2.1 passes when every automated and automated-local row has a tagged test', () => {
    expect(checkTags([row('3.4.1', 'automated'), row('3.4.4', 'automated-local')], [test('SEC-3.1 headers', 'prod-safe', 'asvs-3.4.1', 'asvs-3.4.4')])).toEqual([])
  })

  it('SEC-2.2 fails a tag on a row that is not automated', () => {
    expect(checkTags([row('6.2.1', 'N/A')], [test('SEC-6.9 stray', 'asvs-6.2.1')])).toEqual([
      'test "SEC-6.9 stray" carries @asvs-6.2.1, but its row is N/A, not automated or automated-local',
    ])
  })
})

describe('skipped tests', () => {
  it('SEC-2.3 names a test marked skip, fixme or expected to fail', () => {
    const tests = [
      { title: 'a', file: 'f.ts', tags: [], expectedStatus: 'passed', annotations: [] },
      { title: 'b', file: 'f.ts', tags: [], expectedStatus: 'skipped', annotations: ['skip'] },
      { title: 'c', file: 'f.ts', tags: [], expectedStatus: 'passed', annotations: ['fixme'] },
      { title: 'd', file: 'f.ts', tags: [], expectedStatus: 'failed', annotations: ['fail'] },
    ]
    expect(checkSkipped(tests)).toEqual([
      'test "b" in f.ts is marked skip, fail or fixme',
      'test "c" in f.ts is marked skip, fail or fixme',
      'test "d" in f.ts is marked skip, fail or fixme',
    ])
  })

  it('SEC-2.3 finds a skip call in a spec source', () => {
    expect(findSkipCalls('x.spec.ts', "test.skip('SEC-1.1 later', async () => {})\ntest('SEC-1.2 ok', () => {})")).toEqual(['x.spec.ts calls .skip'])
    expect(findSkipCalls('x.spec.ts', "test('SEC-1.2 ok', () => {})")).toEqual([])
    expect(findSkipCalls('x.spec.ts', "test('SEC-1.3', async ({}, testInfo) => { testInfo.skip(true, 'later') })")).toEqual(['x.spec.ts calls .skip'])
    expect(findSkipCalls('x.spec.ts', "test('SEC-1.4', async () => { test.info().fixme() })")).toEqual(['x.spec.ts calls .fixme'])
  })

  it('SEC-10.5 a beforeAll or afterAll in a file the production run loads fails; elsewhere it is fine', () => {
    expect(findProductionHooks('e2e/security/served.spec.ts', "test.beforeAll(async () => {})\ntest.describe.afterAll(() => {})")).toHaveLength(2)
    expect(findProductionHooks('e2e/security/served.spec.ts', "test.beforeEach(async () => {})")).toEqual([])
    expect(findProductionHooks('e2e/security/browser.spec.ts', "test.beforeAll(async () => {})")).toEqual([])
    expect(findProductionHooks('e2e/security/served.spec.ts', "const { beforeAll: once } = test")).toHaveLength(1)
    expect(findProductionHooks('e2e/security/served.spec.ts', "test.extend({ x: [async ({}, use) => use(1), { scope: 'worker' }] })")).toHaveLength(1)
    expect(findProductionHooks('e2e/security/served.spec.ts', "import { test } from '@playwright/test'")).toHaveLength(1)
  })
})

describe('target level', () => {
  it('SEC-1.1 with a Level 1 target, a Level 2 id is outside the target and need not appear', () => {
    const levels = { '1.1.1': 2, '1.2.1': 1 }
    expect(checkIds([row('1.2.1', 'manual', undefined, 1)], levels, 1)).toEqual([])
    expect(checkIds([row('1.1.1', 'manual'), row('1.2.1', 'manual', undefined, 1)], levels, 1)).toEqual(['1.1.1 is Level 2, outside the target'])
  })
})

describe('template markers', () => {
  // Built from parts so this file holds no marker of its own.
  const marker = ['TODO', '(asvs)'].join('')

  it('names each line that still holds a template marker', () => {
    expect(findTemplateTodos('e2e/security/x.spec.ts', `const a = 1\n// ${marker}: list the screens\nconst b = 2`)).toEqual(['e2e/security/x.spec.ts:2 still has a template marker to fill in'])
    expect(findTemplateTodos('e2e/security/x.spec.ts', '// TODO: something else')).toEqual([])
    expect(findTemplateTodos('docs/security/asvs-design-map.md', `N/A today: ${'{{'}NA_SECTIONS}}.`)).toHaveLength(1)
    expect(findTemplateTodos('.github/workflows/x.yml', 'token: ${{ github.token }}')).toEqual([])
  })
})
