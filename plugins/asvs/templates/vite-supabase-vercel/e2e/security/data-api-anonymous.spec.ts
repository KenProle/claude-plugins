// Group 2c: the Data API as an anonymous visitor, by reads alone (SEC-4.5). @prod-safe: it uses only
// the publishable key and GET requests, so the weekly production run (SEC-11) runs it against
// production as well as the local stack. SEC-4.1 (data-api-strangers.spec.ts) covers more, with
// POST calls and the service_role key, on the local stack only.
import { COVERED_OBJECTS, RPC_ARGUMENTS } from './support/covered-objects.ts'
import { permissionRefused, PublicCaller, type PublicResult } from './support/public-api.ts'
import { publicStackFromEnv } from './support/stack.ts'
import { expect, test } from './support/test.ts'

const READ_ONLY = '@prod-safe'

/** A response for a failure message: its status and the error code or row count, never row contents (the message reaches the production run's log). */
function described(r: PublicResult): string {
  if (Array.isArray(r.body)) return `${r.status}, ${r.body.length} rows`
  const code = (r.body as { code?: unknown } | null)?.code
  return `${r.status}${typeof code === 'string' ? `, code ${code}` : ''}`
}

test.describe('SEC-4 the Data API gives strangers nothing', () => {
  test('SEC-4.5 Anonymous visitor reads nothing, by reads alone', { tag: [READ_ONLY, '@asvs-8.2.1', '@asvs-8.2.2', '@asvs-8.3.1'] }, async () => {
    const anon = new PublicCaller(publicStackFromEnv())

    // TODO(asvs): the paths anon may use (an empty list when none) and, below, the functions anon may run.
    // What anon may use, as PostgREST lists it for anon's privileges: only applied_migrations (the example's migration-version check).
    // Production may refuse anon the document altogether, which reveals even less.
    const doc = await anon.openApi()
    if (doc.status === 200) {
      const paths = Object.keys((doc.body as { paths?: Record<string, unknown> }).paths ?? {}).filter((p) => p !== '/')
      expect(paths, 'anon may use only rpc/applied_migrations').toEqual(['/rpc/applied_migrations'])
    } else {
      expect([401, 403, 404], `OpenAPI document for anon: ${doc.status}`).toContain(doc.status)
    }

    for (const table of COVERED_OBJECTS.tables) {
      const r = await anon.table(table)
      const empty = r.status === 200 && Array.isArray(r.body) && r.body.length === 0
      expect(r.status === 401 || r.status === 403 || empty, `anonymous read of ${table}: ${described(r)}`).toBe(true)
    }

    for (const fn of COVERED_OBJECTS.functions) {
      expect(RPC_ARGUMENTS[fn], `${fn} has placeholder arguments in covered-objects.ts`).toBeDefined()
      const r = await anon.rpc(fn, RPC_ARGUMENTS[fn])
      if (fn === 'applied_migrations') {
        expect(r.status).toBe(200)
        expect(Array.isArray(r.body) && r.body.length > 0 && r.body.every((v) => typeof v === 'string' && /^\d{14}$/.test(v)), 'applied_migrations returns only migration versions').toBe(true)
      } else {
        expect(permissionRefused(r), `anonymous call of ${fn}: ${described(r)}`).toBe(true)
      }
    }

    // GraphQL: off locally; whatever production answers, anon must see no table through it.
    const gql = await anon.graphql('{ __schema { queryType { fields { name } } } }')
    const fields = (gql.body as { data?: { __schema?: { queryType?: { fields?: { name: string }[] } } } } | null)?.data?.__schema?.queryType?.fields ?? []
    expect(fields.map((f) => f.name).filter((n) => /Collection$/.test(n)), `GraphQL tables visible to anon (${gql.status})`).toEqual([])
  })
})
