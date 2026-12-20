// Tests for asvs-matrix.mjs. Run with `node --test plugins/asvs/scripts/*.test.mjs` (no dependency).
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { anchor, fillHeader, idsDocument, loadLabels, loadRequirements, matrixTables, parseRows, refreshMatrix, replaceSummary, select, summaryTable } from './asvs-matrix.mjs'

const SCRIPT = fileURLToPath(new URL('./asvs-matrix.mjs', import.meta.url))
const reqs = loadRequirements()
const labels = loadLabels()

test('the vendored list is ASVS 5.0.0: 345 requirements, 70 at Level 1, 253 up to Level 2', () => {
  assert.equal(reqs.length, 345)
  assert.equal(reqs.filter((r) => r.level === 1).length, 70)
  assert.equal(reqs.filter((r) => r.level <= 2).length, 253)
  assert.equal(new Set(reqs.map((r) => r.id)).size, 345)
})

test('every Level 1 and 2 requirement has a label, and no label names an unknown id', () => {
  const ids = new Set(reqs.map((r) => r.id))
  for (const r of reqs.filter((x) => x.level <= 2)) assert.ok(labels.labels[r.id], `label for ${r.id}`)
  for (const id of Object.keys(labels.labels)) assert.ok(ids.has(id), `${id} is a 5.0.0 id`)
  for (const c of new Set(reqs.map((r) => r.chapterId))) assert.match(labels.chapterFiles[c], /^0x\d\d-V\d+-.+\.md$/)
})

test('anchor follows GitHub heading ids', () => {
  assert.equal(anchor('V1.1 Encoding and Sanitization Architecture'), 'v11-encoding-and-sanitization-architecture')
  assert.equal(anchor('V1.4 Memory, String, and Unmanaged Code'), 'v14-memory-string-and-unmanaged-code')
  assert.equal(anchor('V2.4 Anti-automation'), 'v24-anti-automation')
})

test('the Level 2 tables hold 253 rows, all todo, and Level 1 holds 70', () => {
  const l2 = parseRows(matrixTables(reqs, labels, 2))
  assert.equal(l2.length, 253)
  assert.ok(l2.every((r) => r.status === 'todo' && r.level <= 2))
  assert.equal(parseRows(matrixTables(reqs, labels, 1)).length, 70)
})

test('Level 3 is refused for want of labels', () => {
  assert.throws(() => matrixTables(reqs, labels, 3), /no label/)
})

test('the ids document keeps ids and levels only', () => {
  const doc = idsDocument(reqs)
  assert.equal(Object.keys(doc.levels).length, 345)
  assert.equal(doc.levels['1.2.10'], 3)
  assert.ok(!JSON.stringify(doc).includes('Verify that'))
})

test('fillHeader refuses an unfilled placeholder', () => {
  assert.equal(fillHeader('a {{X}} b', { X: '1' }), 'a 1 b')
  assert.throws(() => fillHeader('{{Y}}', {}), /\{\{Y\}\}/)
})

test('summary counts statuses and replaces only the marked block', () => {
  const rows = [{ status: 'manual' }, { status: 'manual' }, { status: 'gap' }, { status: 'todo' }]
  const table = summaryTable(rows)
  assert.match(table, /\| `manual` \| 2 \|/)
  assert.match(table, /not scoped yet .* \| 1 \|/)
  assert.match(table, /\| Total \| 4 \|/)
  const md = 'before\n<!-- asvs-summary:start -->\nold\n<!-- asvs-summary:end -->\nafter'
  assert.equal(replaceSummary(md, 'NEW'), 'before\n<!-- asvs-summary:start -->\nNEW\n<!-- asvs-summary:end -->\nafter')
  assert.throws(() => replaceSummary('no markers', 'x'), /asvs-summary/)
})

test('select matches ids, sections and chapters', () => {
  assert.deepEqual(select(reqs, ['7.4.1']).map((r) => r.id), ['7.4.1'])
  assert.ok(select(reqs, ['7.4']).every((r) => r.id.startsWith('7.4.')))
  assert.ok(select(reqs, ['V17']).length > 0)
  assert.equal(select(reqs, ['1.1']).some((r) => r.id.startsWith('1.10')), false)
})

test('skeleton writes a matrix and ids file, and refuses to overwrite them', () => {
  const dir = mkdtempSync(join(tmpdir(), 'asvs-matrix-'))
  try {
    const args = [SCRIPT, 'skeleton', '--level', '2', '--project', 'Example', '--out', dir, '--date', '2026-01-01', '--adr', '[ADR 0007](../adr/0007-x.md)']
    const first = spawnSync(process.execPath, args, { encoding: 'utf8' })
    assert.equal(first.status, 0, first.stderr)
    const md = readFileSync(join(dir, 'asvs.md'), 'utf8')
    assert.match(md, /^# ASVS 5\.0 Level 2 matrix/)
    assert.match(md, /How Example meets/)
    assert.ok(!/\{\{[A-Z_]+\}\}/.test(md), 'no placeholder left')
    assert.match(md, /\| not scoped yet \(`todo` or unknown\) \| 253 \|/)
    assert.equal(JSON.parse(readFileSync(join(dir, 'asvs-5.0.0-ids.json'), 'utf8')).version, '5.0.0')
    const again = spawnSync(process.execPath, args, { encoding: 'utf8' })
    assert.notEqual(again.status, 0)
    assert.match(again.stderr, /already exists/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('skeleton writes nothing when only the ids file exists', () => {
  const dir = mkdtempSync(join(tmpdir(), 'asvs-matrix-'))
  try {
    writeFileSync(join(dir, 'asvs-5.0.0-ids.json'), '{}')
    const r = spawnSync(process.execPath, [SCRIPT, 'skeleton', '--level', '1', '--project', 'Example', '--out', dir], { encoding: 'utf8' })
    assert.notEqual(r.status, 0)
    assert.ok(!existsSync(join(dir, 'asvs.md')), 'no matrix written')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('refresh to Level 2 keeps the header and scoped rows, adds the new rows as todo', () => {
  const header = '# My matrix\n\nOur notes.\n\n<!-- asvs-summary:start -->\n<!-- asvs-summary:end -->\n'
  const level1 = `${header}\n${matrixTables(reqs, labels, 1)}`
  const scoped = level1.replace(/^(\| \[1\.2\.1\][^|]*\|[^|]*\|) todo \|  \|$/m, '$1 automated | SEC-1.1 in `e2e/security/x.spec.ts` |')
  assert.notEqual(scoped, level1)
  const { md, added, dropped } = refreshMatrix(scoped, reqs, labels, 2)
  assert.ok(md.startsWith('# My matrix\n\nOur notes.'))
  assert.match(md, /\| \[1\.2\.1\][^\n]*\| automated \| SEC-1\.1 in `e2e\/security\/x\.spec\.ts` \|/)
  assert.equal(parseRows(md).length, 253)
  assert.equal(added.length, 253 - 70)
  assert.deepEqual(dropped, [])
  assert.match(md, /\| `automated` \| 1 \|/)
  const back = refreshMatrix(md, reqs, labels, 1)
  assert.equal(back.dropped.length, 253 - 70)
  assert.equal(parseRows(back.md).length, 70)
})
