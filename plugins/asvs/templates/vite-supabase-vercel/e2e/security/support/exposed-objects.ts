// What the Data API exposes, read from the local stack, and the list of objects the tests cover (SEC-4.4).
import { Caller } from './data-api.ts'
import { COVERED_OBJECTS } from './covered-objects.ts'
import type { Stack } from './stack.ts'

export { COVERED_OBJECTS, RPC_ARGUMENTS } from './covered-objects.ts'

export function coveredNames(): string[] {
  return [
    ...COVERED_OBJECTS.tables.map((t) => `rest:${t}`),
    ...COVERED_OBJECTS.functions.map((f) => `rpc:${f}`),
    ...COVERED_OBJECTS.graphql.map((g) => `graphql:${g}`),
  ].sort()
}

/** Objects in `actual` missing from `covered`, and entries in `covered` with no object behind them. */
export function compareExposed(actual: string[], covered: string[]): { missing: string[]; stale: string[] } {
  const have = new Set(actual)
  const want = new Set(covered)
  return {
    missing: [...have].filter((n) => !want.has(n)).sort(),
    stale: [...want].filter((n) => !have.has(n)).sort(),
  }
}

interface OpenApi {
  paths: Record<string, { post?: { parameters?: { in?: string; schema?: { properties?: Record<string, { type?: string; format?: string }> } }[] } }>
}

async function readOpenApi(stack: Stack): Promise<OpenApi> {
  const doc = await new Caller(stack, stack.serviceRoleKey).send('GET', '/rest/v1/')
  if (doc.status !== 200 || typeof doc.body !== 'object' || !doc.body) throw new Error(`PostgREST's OpenAPI document was not readable (${doc.status})`)
  return doc.body as OpenApi
}

/** A made-up value of a PostgREST parameter's type, so a call matches the function's signature and reaches the permission check. */
export function placeholderFor(schema: { type?: string; format?: string }): unknown {
  const format = schema.format ?? ''
  if (format === 'uuid') return '00000000-0000-0000-0000-000000000000'
  if (format === 'date') return '2026-01-01'
  if (/^timestamp/.test(format)) return '2026-01-01T00:00:00Z'
  switch (schema.type) {
    case 'integer':
    case 'number':
      return 0
    case 'boolean':
      return false
    case 'array':
      return []
    case 'object':
      return {}
    default:
      return 'x'
  }
}

/** For each exposed function, a body of placeholder arguments built from the OpenAPI document (every named parameter). */
export async function readRpcArguments(stack: Stack): Promise<Record<string, Record<string, unknown>>> {
  const doc = await readOpenApi(stack)
  const out: Record<string, Record<string, unknown>> = {}
  for (const [path, item] of Object.entries(doc.paths)) {
    if (!path.startsWith('/rpc/')) continue
    const body = item.post?.parameters?.find((p) => p.in === 'body')
    const props = body?.schema?.properties ?? {}
    out[path.slice('/rpc/'.length)] = Object.fromEntries(Object.entries(props).map(([name, schema]) => [name, placeholderFor(schema)]))
  }
  return out
}

/** Reads the exposed objects with the service_role key: the OpenAPI document PostgREST publishes and a GraphQL introspection. */
export async function readExposedObjects(stack: Stack): Promise<string[]> {
  const admin = new Caller(stack, stack.serviceRoleKey)
  const doc = await readOpenApi(stack)
  const paths = Object.keys(doc.paths).filter((p) => p !== '/')
  const names = paths.map((p) => (p.startsWith('/rpc/') ? `rpc:${p.slice('/rpc/'.length)}` : `rest:${p.slice(1)}`))

  const gql = await admin.graphql('{ __schema { queryType { fields { name } } mutationType { fields { name } } } }')
  const body = gql.body as { data?: { __schema?: { queryType?: { fields?: { name: string }[] }; mutationType?: { fields?: { name: string }[] } } }; errors?: { message: string }[] }
  const schema = body.data?.__schema
  if (schema) {
    for (const f of schema.queryType?.fields ?? []) names.push(`graphql:Query.${f.name}`)
    for (const f of schema.mutationType?.fields ?? []) names.push(`graphql:Mutation.${f.name}`)
  } else if (!/pg_graphql extension is not enabled/i.test(JSON.stringify(body.errors ?? []))) {
    // GraphQL answers with something other than "not enabled" and no schema: do not guess.
    throw new Error(`GraphQL introspection gave neither a schema nor "not enabled": ${JSON.stringify(body).slice(0, 200)}`)
  }
  return names.sort()
}
