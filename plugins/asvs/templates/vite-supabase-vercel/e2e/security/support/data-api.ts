// Small helpers for talking to the local Data API (PostgREST, GraphQL, Auth) as one caller.
import { readFileSync } from 'node:fs'
import { USERS_FILE, type UserKey, type UserMap } from './fixture.ts'
import { stackFromEnv, type Stack } from './stack.ts'

export interface Result {
  status: number
  body: unknown
}

export function loadUsers(): UserMap {
  return JSON.parse(readFileSync(USERS_FILE, 'utf8')) as UserMap
}

export class Caller {
  readonly stack: Stack
  private token: string | null
  constructor(stack: Stack, token: string | null) {
    this.stack = stack
    this.token = token
  }

  async send(method: string, path: string, body?: unknown, prefer?: string): Promise<Result> {
    const headers: Record<string, string> = { apikey: this.stack.publishableKey, 'Content-Type': 'application/json' }
    if (this.token) headers.Authorization = `Bearer ${this.token}`
    if (prefer) headers.Prefer = prefer
    const res = await fetch(`${this.stack.url}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) })
    const text = await res.text()
    let parsed: unknown = text
    try {
      parsed = text ? JSON.parse(text) : null
    } catch {
      // Not JSON: keep the text.
    }
    return { status: res.status, body: parsed }
  }

  get(table: string, query = 'select=*') {
    return this.send('GET', `/rest/v1/${table}?${query}`)
  }
  insert(table: string, row: unknown) {
    return this.send('POST', `/rest/v1/${table}`, row, 'return=representation')
  }
  update(table: string, query: string, patch: unknown) {
    return this.send('PATCH', `/rest/v1/${table}?${query}`, patch, 'return=representation')
  }
  remove(table: string, query: string) {
    return this.send('DELETE', `/rest/v1/${table}?${query}`, undefined, 'return=representation')
  }
  rpc(name: string, args: unknown = {}) {
    return this.send('POST', `/rest/v1/rpc/${name}`, args)
  }
  graphql(query: string) {
    return this.send('POST', '/graphql/v1', { query })
  }
}

export const anonymous = (stack: Stack = stackFromEnv()) => new Caller(stack, null)
export const asUser = (key: UserKey, stack: Stack = stackFromEnv()) => new Caller(stack, loadUsers()[key].accessToken)
/** Reads the truth about a row regardless of RLS, to prove a refused write changed nothing. */
export const asServiceRole = (stack: Stack = stackFromEnv()) => new Caller(stack, stack.serviceRoleKey)

/** The rows of a successful list response; fails loudly on anything else. */
export function rows(r: Result): Record<string, unknown>[] {
  if (r.status !== 200 || !Array.isArray(r.body)) throw new Error(`expected a list, got ${r.status}: ${JSON.stringify(r.body).slice(0, 200)}`)
  return r.body as Record<string, unknown>[]
}

/** True when the response is a refusal (401, 403 or 404) rather than data. */
export const refused = (r: Result) => r.status === 401 || r.status === 403 || r.status === 404

/**
 * True when a function call was refused for permission: 401 or 403, or Postgres's insufficient_privilege (42501).
 * A 404 is not a refusal here: PostgREST answers 404 (PGRST202) when the arguments match no function, which would pass without any permission check.
 */
export const rpcRefused = (r: Result) => r.status === 401 || r.status === 403 || (typeof r.body === 'object' && r.body !== null && (r.body as { code?: unknown }).code === '42501')

/** The error pg_graphql-less stacks answer with. Local GraphQL is off, so there is nothing to read through it. */
export function graphqlDisabled(r: Result): boolean {
  const errors = (r.body as { errors?: { message?: string }[]; data?: unknown } | null)?.errors
  return r.status === 200 && Array.isArray(errors) && errors.length > 0 && errors.every((e) => /pg_graphql extension is not enabled/i.test(e.message ?? ''))
}
