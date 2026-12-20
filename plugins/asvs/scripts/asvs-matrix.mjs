#!/usr/bin/env node
// asvs-matrix: builds and maintains a project's ASVS 5.0.0 matrix (docs/security/asvs.md) from the
// requirement list vendored in ../data/asvs-5.0.0/ (OWASP, CC BY-SA 4.0) and the plugin's own short
// labels in ../labels/. Plain Node, no dependency. Nothing here talks to the network.
//
//   node asvs-matrix.mjs skeleton --level <1|2> --project <name> --out <dir> [--prefix SEC] [--adr <markdown link>]
//        [--suite-dir e2e/security] [--coverage-command "npm run test:asvs-coverage"] [--date YYYY-MM-DD]
//       Writes <dir>/asvs.md (every requirement at the level, status `todo`) and <dir>/asvs-5.0.0-ids.json.
//       Refuses to overwrite either file.
//   node asvs-matrix.mjs refresh <matrix.md> --level <1|2> --out <new file>
//       Rebuilds the tables for the level (after a level change, or new labels) into a new file: the old
//       file's header and every row it already has (status, proof, label) are kept, new rows are `todo`,
//       and rows no longer in scope are listed. Refuses to overwrite; compare, then move it into place.
//   node asvs-matrix.mjs ids --out <dir>
//       Writes only <dir>/asvs-5.0.0-ids.json (ids and levels, no requirement text).
//   node asvs-matrix.mjs text <id or prefix>...
//       Prints the standard's own text for requirements, for reading while scoping (6.3.1, 7.4, V8).
//   node asvs-matrix.mjs summary <matrix.md> [--write]
//       Counts rows per status; with --write, replaces the block between the asvs-summary markers.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const PLUGIN = join(HERE, '..')
export const VERSION = '5.0.0'
const DATA = join(PLUGIN, 'data', 'asvs-5.0.0', 'OWASP_Application_Security_Verification_Standard_5.0.0_en.flat.json')
const LABELS = join(PLUGIN, 'labels', 'asvs-5.0.0-labels.json')
const HEADER = join(PLUGIN, 'templates', 'docs', 'security', 'asvs-header.md')
const LINK_BASE = 'https://github.com/OWASP/ASVS/blob/v5.0.0_release/5.0/en/'
export const STATUSES = ['automated', 'automated-local', 'pgTAP', 'unit', 'manual', 'N/A', 'gap']

/** The requirement list: [{ id: '1.1.1', level: 2, chapterId: 'V1', chapter, sectionId: 'V1.1', section, text }]. */
export function loadRequirements(path = DATA) {
  const raw = JSON.parse(readFileSync(path, 'utf8')).requirements
  return raw.map((r) => ({
    id: r.req_id.replace(/^V/, ''),
    level: Number(r.L),
    chapterId: r.chapter_id,
    chapter: r.chapter_name,
    sectionId: r.section_id,
    section: r.section_name,
    text: r.req_description,
  }))
}

export function loadLabels(path = LABELS) {
  return JSON.parse(readFileSync(path, 'utf8'))
}

/** GitHub's anchor for a heading such as "V1.1 Encoding and Sanitization Architecture". */
export function anchor(heading) {
  return heading
    .toLowerCase()
    .replace(/[^a-z0-9 -]/g, '')
    .replaceAll(' ', '-')
}

/** `{ '1.1.1': 2, ... }` for every requirement, as the coverage check reads it. */
export function idsDocument(reqs) {
  return {
    standard: 'OWASP Application Security Verification Standard',
    version: VERSION,
    source: 'https://github.com/OWASP/ASVS/tree/v5.0.0_release/5.0 (commit 5cf9b03), docs_en flat JSON; requirement ids and levels only',
    levels: Object.fromEntries(reqs.map((r) => [r.id, r.level])),
  }
}

/** The matrix's tables: one heading per chapter, one table per section that has a requirement at or below `level`. */
export function matrixTables(reqs, labels, level) {
  const inScope = reqs.filter((r) => r.level <= level)
  const missing = inScope.filter((r) => !labels.labels[r.id]).map((r) => r.id)
  if (missing.length) throw new Error(`no label for ${missing.length} requirement(s) at Level ${level}: ${missing.slice(0, 5).join(', ')}${missing.length > 5 ? ', ...' : ''}. Level 3 is not supported yet.`)
  const out = []
  let chapter = null
  let section = null
  for (const r of inScope) {
    if (r.chapterId !== chapter) {
      chapter = r.chapterId
      section = null
      out.push(`## ${r.chapterId} ${r.chapter}`, '')
    }
    if (r.sectionId !== section) {
      section = r.sectionId
      out.push(`### ${r.sectionId} ${r.section}`, '', '| ASVS | Requirement | Status | Proof |', '|---|---|---|---|')
    }
    const file = labels.chapterFiles[r.chapterId]
    if (!file) throw new Error(`no chapter file for ${r.chapterId}`)
    const link = `${LINK_BASE}${file}#${anchor(`${r.sectionId} ${r.section}`)}`
    out.push(`| [${r.id}](${link}) (L${r.level}) | ${labels.labels[r.id]} | todo |  |`)
    const next = inScope[inScope.indexOf(r) + 1]
    if (!next || next.sectionId !== section) out.push('')
  }
  return out.join('\n')
}

export function fillHeader(template, values) {
  const out = template.replace(/\{\{([A-Z_]+)\}\}/g, (m, key) => {
    if (!(key in values)) throw new Error(`header placeholder ${m} has no value`)
    return values[key]
  })
  return out
}

/** Rows of every table: | [3.4.3](link) (L2) | label | status | proof |. Same rules as the project's coverage check. */
export function parseRows(markdown) {
  const rows = []
  for (const line of markdown.split(/\r?\n/)) {
    if (!line.startsWith('|')) continue
    const cells = line
      .replace(/\\\|/g, '\u0000')
      .replace(/^\||\|\s*$/g, '')
      .split('|')
      .map((c) => c.replaceAll('\u0000', '|').trim())
    const m = /^\[?(\d+\.\d+\.\d+)\]?(?:\([^)]*\))?\s*\(L([123])\)$/.exec(cells[0] ?? '')
    if (m) rows.push({ id: m[1], level: Number(m[2]), status: cells[2] ?? '' })
  }
  return rows
}

export function summaryTable(rows) {
  const count = (s) => rows.filter((r) => r.status === s).length
  const other = rows.filter((r) => !STATUSES.includes(r.status))
  const lines = ['| Status | Rows |', '|---|---|', ...STATUSES.map((s) => `| \`${s}\` | ${count(s)} |`)]
  if (other.length) lines.push(`| not scoped yet (\`todo\` or unknown) | ${other.length} |`)
  lines.push(`| Total | ${rows.length} |`)
  return lines.join('\n')
}

const START = '<!-- asvs-summary:start -->'
const END = '<!-- asvs-summary:end -->'

export function replaceSummary(markdown, table) {
  const a = markdown.indexOf(START)
  const b = markdown.indexOf(END)
  if (a < 0 || b < a) throw new Error(`the matrix has no ${START} ... ${END} block`)
  return `${markdown.slice(0, a + START.length)}\n${table}\n${markdown.slice(b)}`
}

/** The id in a table row line, or null. */
function rowId(line) {
  return /^\|\s*\[?(\d+\.\d+\.\d+)\]?/.exec(line)?.[1] ?? null
}

/**
 * The matrix rebuilt for `level` from an existing one: its header (everything before the first
 * chapter heading) and its rows are kept, requirements it lacks get `todo` rows. Returns the text, the
 * ids added and the ids dropped (in the old matrix but not at this level).
 */
export function refreshMatrix(oldMarkdown, reqs, labels, level) {
  const lines = oldMarkdown.split(/\r?\n/)
  const firstChapter = lines.findIndex((l) => /^## V\d+ /.test(l))
  if (firstChapter < 0) throw new Error('the matrix has no chapter heading (## V1 ...); is this an ASVS matrix?')
  const header = lines.slice(0, firstChapter).join('\n')
  const oldRows = new Map()
  for (const l of lines.slice(firstChapter)) {
    const id = rowId(l)
    if (id) oldRows.set(id, l)
  }
  const added = []
  const kept = new Set()
  const tables = matrixTables(reqs, labels, level)
    .split('\n')
    .map((l) => {
      const id = rowId(l)
      if (!id) return l
      if (oldRows.has(id)) {
        kept.add(id)
        return oldRows.get(id)
      }
      added.push(id)
      return l
    })
    .join('\n')
  const dropped = [...oldRows.keys()].filter((id) => !kept.has(id))
  let md = `${header}\n${tables}`
  md = replaceSummary(md, summaryTable(parseRows(md)))
  return { md, added, dropped }
}

/** Requirements matching ids or prefixes such as `7.4`, `7.4.1` or `V8`. */
export function select(reqs, patterns) {
  return reqs.filter((r) =>
    patterns.some((p) => {
      const q = p.replace(/^V/i, '')
      return r.id === q || r.id.startsWith(`${q}.`)
    }),
  )
}

function parseArgs(argv) {
  const opts = {}
  const rest = []
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a.startsWith('--')) {
      const key = a.slice(2)
      if (key === 'write') opts[key] = true
      else {
        if (i + 1 >= argv.length) throw new Error(`${a} needs a value`)
        opts[key] = argv[++i]
      }
    } else rest.push(a)
  }
  return { opts, rest }
}

function refuseExisting(...paths) {
  for (const path of paths) {
    if (existsSync(path)) throw new Error(`${path} already exists; this script never overwrites a matrix. Edit it, refresh it into a new file, or move it away first.`)
  }
}

function writeNew(path, text) {
  refuseExisting(path)
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, text)
  console.log(`wrote ${path}`)
}

function main(argv) {
  const [command, ...args] = argv
  const { opts, rest } = parseArgs(args)
  const reqs = loadRequirements()
  if (command === 'skeleton') {
    const level = Number(opts.level)
    if (level !== 1 && level !== 2) throw new Error('--level must be 1 or 2 (Level 3 is not supported yet)')
    if (!opts.project || !opts.out) throw new Error('--project and --out are required')
    // Check both before writing either, so a refusal leaves nothing half written.
    refuseExisting(join(opts.out, 'asvs.md'), join(opts.out, 'asvs-5.0.0-ids.json'))
    const labels = loadLabels()
    const n = reqs.filter((r) => r.level <= level).length
    const values = {
      LEVEL: String(level),
      PROJECT: opts.project,
      SCOPE: level === 1 ? `every Level 1 requirement, ${n} of the ${reqs.length}` : `every Level 1 and Level 2 requirement, ${n} of the ${reqs.length}`,
      ADR: opts.adr ?? 'the ADR that adopts it',
      SUITE_DIR: opts['suite-dir'] ?? 'e2e/security',
      PREFIX: opts.prefix ?? 'SEC',
      COVERAGE_COMMAND: opts['coverage-command'] ?? 'npm run test:asvs-coverage',
      DATE: opts.date ?? new Date().toISOString().slice(0, 10),
    }
    const tables = matrixTables(reqs, labels, level)
    let md = `${fillHeader(readFileSync(HEADER, 'utf8'), values)}\n${tables}`
    md = replaceSummary(md, summaryTable(parseRows(md)))
    writeNew(join(opts.out, 'asvs.md'), md)
    writeNew(join(opts.out, 'asvs-5.0.0-ids.json'), `${JSON.stringify(idsDocument(reqs), null, 2)}\n`)
    return
  }
  if (command === 'refresh') {
    const [file] = rest
    const level = Number(opts.level)
    if (!file || !opts.out) throw new Error('name the matrix file, and give --out for the new one')
    if (level !== 1 && level !== 2) throw new Error('--level must be 1 or 2 (Level 3 is not supported yet)')
    refuseExisting(opts.out)
    const { md, added, dropped } = refreshMatrix(readFileSync(file, 'utf8'), reqs, loadLabels(), level)
    writeNew(opts.out, md)
    console.log(`${added.length} new row(s), status todo${added.length ? `: ${added.join(', ')}` : ''}`)
    console.log(`${dropped.length} row(s) no longer in scope at Level ${level}${dropped.length ? `: ${dropped.join(', ')}` : ''}`)
    console.log('Kept: the header and every existing row. Not kept: text between or after the tables. Compare the two files before moving the new one into place.')
    return
  }
  if (command === 'ids') {
    if (!opts.out) throw new Error('--out is required')
    writeNew(join(opts.out, 'asvs-5.0.0-ids.json'), `${JSON.stringify(idsDocument(reqs), null, 2)}\n`)
    return
  }
  if (command === 'text') {
    if (!rest.length) throw new Error('name one or more ids or prefixes, such as 7.4.1, 7.4 or V8')
    const found = select(reqs, rest)
    if (!found.length) throw new Error(`no requirement matches ${rest.join(' ')}`)
    for (const r of found) console.log(`${r.id} (L${r.level}) ${r.chapter} > ${r.section}\n  ${r.text}\n`)
    console.log('Text: OWASP ASVS 5.0.0, CC BY-SA 4.0. Quote it in a project only with that licence and attribution; the matrix uses our own labels.')
    return
  }
  if (command === 'summary') {
    const [file] = rest
    if (!file) throw new Error('name the matrix file')
    const md = readFileSync(file, 'utf8')
    const table = summaryTable(parseRows(md))
    if (opts.write) {
      writeFileSync(file, replaceSummary(md, table))
      console.log(`updated the summary in ${file}`)
    } else console.log(table)
    return
  }
  throw new Error('usage: asvs-matrix.mjs skeleton | refresh | ids | text | summary (see the comment at the top of the file)')
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    main(process.argv.slice(2))
  } catch (e) {
    console.error(`asvs-matrix: ${e.message}`)
    process.exit(1)
  }
}
