// Summarises the production run's Playwright JSON report for the workflow's issue (SEC-11.3): which
// tests failed or passed only on retry, with the SEC scenario and ASVS ids each one proves. Only test
// titles and tags go into the summary, never error text or response bodies from production.
// Usage: node scripts/production-check-summary.mjs <results.json>; prints Markdown.
import { existsSync, readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

function collect(suite, out) {
  for (const spec of suite.specs ?? []) {
    for (const t of spec.tests ?? []) out.push({ title: spec.title, file: spec.file, tags: spec.tags ?? [], status: t.status })
  }
  for (const s of suite.suites ?? []) collect(s, out)
  return out
}

/** The ASVS ids in a test's tags, such as ['3.4.1', '12.2.2']. */
export function asvsIds(tags) {
  return tags.map((t) => /^@?asvs-(\d+\.\d+\.\d+)$/.exec(t)?.[1]).filter(Boolean)
}

/** Markdown for a parsed report, or for no report (the run stopped before any test ran). */
export function summarise(report) {
  if (!report) return 'The production run stopped before any test ran (for example, the production bundle could not be read). See the run log.'
  const tests = (report.suites ?? []).flatMap((s) => collect(s, []))
  const failed = tests.filter((t) => t.status === 'unexpected')
  const flaky = tests.filter((t) => t.status === 'flaky')
  const line = (t) => {
    const ids = asvsIds(t.tags)
    // In code spans, so an @ in a title cannot mention anyone in the issue.
    return `- \`${t.title.replaceAll('`', "'")}\` (\`e2e/security/${t.file}\`)${ids.length ? `: ASVS ${ids.join(', ')}` : ''}`
  }
  const parts = [`The weekly read-only security run against production ran ${tests.length} tests: ${failed.length} failed, ${flaky.length} passed only on retry.`]
  if (failed.length) parts.push(`Failed:\n\n${failed.map(line).join('\n')}`)
  if (flaky.length) parts.push(`Passed only on retry:\n\n${flaky.map(line).join('\n')}`)
  if (!failed.length && !flaky.length && report.stats?.unexpected) parts.push('Playwright reported a failure outside the tests (a fixture or the configuration). See the run log.')
  parts.push('The ASVS ids name rows of `docs/security/asvs.md`. Rerun with `npm run test:security:production` after a fix.')
  return parts.join('\n\n')
}

function main() {
  const file = process.argv[2]
  const report = file && existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null
  console.log(summarise(report))
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main()
