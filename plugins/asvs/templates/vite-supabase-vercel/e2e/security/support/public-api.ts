// The Data API as a visitor with only the publishable key, by reads alone: what a @prod-safe test
// uses (SEC-4.5), so it can run against production. Every method sends GET; there is no way to send
// a token or a write through it. The guard (support/guard.ts) still checks each request.
import type { PublicStack } from './stack.ts'

export interface PublicResult {
  status: number
  body: unknown
}

export class PublicCaller {
  readonly stack: PublicStack
  constructor(stack: PublicStack) {
    this.stack = stack
  }

  async get(path: string): Promise<PublicResult> {
    const res = await fetch(`${this.stack.url}${path}`, { method: 'GET', headers: { apikey: this.stack.publishableKey, Accept: 'application/json' } })
    const text = await res.text()
    let body: unknown = text
    try {
      body = text ? JSON.parse(text) : null
    } catch {
      // Not JSON: keep the text.
    }
    return { status: res.status, body }
  }

  /** A table or view, through PostgREST. */
  table(name: string) {
    return this.get(`/rest/v1/${encodeURIComponent(name)}?select=*&limit=1`)
  }

  /** A function, called by GET: PostgREST runs it in a read-only transaction, after the permission check. */
  rpc(name: string, args: Record<string, string>) {
    const query = new URLSearchParams(args).toString()
    return this.get(`/rest/v1/rpc/${encodeURIComponent(name)}${query ? `?${query}` : ''}`)
  }

  /** PostgREST's OpenAPI document as this caller sees it (it lists only what the caller's role may use). */
  openApi() {
    return this.get('/rest/v1/')
  }

  /** A GraphQL query by GET. */
  graphql(query: string) {
    return this.get(`/graphql/v1?query=${encodeURIComponent(query)}`)
  }
}

/** True when a function call was refused for permission: 401 or 403, or Postgres's insufficient_privilege (42501). */
export const permissionRefused = (r: PublicResult) => r.status === 401 || r.status === 403 || (typeof r.body === 'object' && r.body !== null && (r.body as { code?: unknown }).code === '42501')
