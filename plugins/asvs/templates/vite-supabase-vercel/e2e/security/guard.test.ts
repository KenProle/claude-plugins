// @vitest-environment node
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { describe, expect, it } from 'vitest'
import { checkProdSafe, contextOptionProblems, guardApiRequestFactory, guardApiRequests, guardBrowserContexts, guardGlobalFetch, Recorder, refuseMethods, type Access } from './support/guard.ts'

const PUBLISHABLE = 'sb_publishable_made_up_key'
const userJwt = `eyJhbGciOiJIUzI1NiJ9.${Buffer.from(JSON.stringify({ role: 'authenticated', sub: 'ann' })).toString('base64url')}.sig`
const anonJwt = `eyJhbGciOiJIUzI1NiJ9.${Buffer.from(JSON.stringify({ role: 'anon' })).toString('base64url')}.sig`

describe('@prod-safe guard', () => {
  it('SEC-10.3 passes a log of GET, HEAD, OPTIONS and TRACE requests with no user token', () => {
    const log: Access[] = [
      { kind: 'http', method: 'GET', url: 'http://127.0.0.1:4173/' },
      { kind: 'http', method: 'HEAD', url: 'http://127.0.0.1:4173/manifest.webmanifest' },
      { kind: 'http', method: 'OPTIONS', url: 'http://127.0.0.1:54321/rest/v1/' },
      { kind: 'http', method: 'TRACE', url: 'http://127.0.0.1:4173/' },
      { kind: 'http', method: 'GET', url: 'http://127.0.0.1:54321/rest/v1/', authorization: `Bearer ${PUBLISHABLE}` },
      { kind: 'http', method: 'GET', url: 'http://127.0.0.1:54321/rest/v1/', authorization: `Bearer ${anonJwt}` },
    ]
    expect(checkProdSafe(log, PUBLISHABLE)).toEqual([])
  })

  it('SEC-10.3 reports a POST and names it', () => {
    const problems = checkProdSafe([{ kind: 'http', method: 'POST', url: 'http://127.0.0.1:54321/rest/v1/rpc/create_household' }], PUBLISHABLE)
    expect(problems).toHaveLength(1)
    expect(problems[0]).toContain('POST http://127.0.0.1:54321/rest/v1/rpc/create_household')
  })

  it('SEC-10.3 reports a request that carries a signed-in user token', () => {
    const problems = checkProdSafe([{ kind: 'http', method: 'GET', url: 'http://127.0.0.1:54321/rest/v1/purchases', authorization: `Bearer ${userJwt}` }], PUBLISHABLE)
    expect(problems).toHaveLength(1)
    expect(problems[0]).toContain("signed-in user's")
    expect(problems[0]).toContain('/rest/v1/purchases')
  })

  it('SEC-10.3 reports a read from dist/', () => {
    const problems = checkProdSafe([{ kind: 'file', path: 'dist/assets/index-abc.js' }], PUBLISHABLE)
    expect(problems).toEqual(['reads a local file (dist/assets/index-abc.js)'])
  })

  it('SEC-10.3 reports every problem in a mixed log', () => {
    const log: Access[] = [
      { kind: 'http', method: 'GET', url: 'http://x/ok' },
      { kind: 'http', method: 'DELETE', url: 'http://x/bad', authorization: `Bearer ${userJwt}` },
      { kind: 'file', path: 'dist/index.html' },
    ]
    expect(checkProdSafe(log, PUBLISHABLE)).toHaveLength(3)
  })
})

const serviceJwt = `eyJhbGciOiJIUzI1NiJ9.${Buffer.from(JSON.stringify({ role: 'service_role' })).toString('base64url')}.sig`

describe('@prod-safe guard blocks, per route', () => {
  it('SEC-10.3 reports a user token in the apikey header, and lets the publishable key through', () => {
    const get = (apikey: string): Access => ({ kind: 'http', method: 'GET', url: 'http://x/rest/v1/', apikey })
    expect(checkProdSafe([get(PUBLISHABLE), get(anonJwt)], PUBLISHABLE)).toEqual([])
    expect(checkProdSafe([get(userJwt)], PUBLISHABLE)).toHaveLength(1)
    expect(checkProdSafe([get(serviceJwt)], PUBLISHABLE)).toHaveLength(1)
    expect(checkProdSafe([get('sb_secret_abc')], PUBLISHABLE)).toHaveLength(1)
  })

  it('SEC-10.3 reports a credential in Authorization that is not Bearer-shaped', () => {
    const problems = checkProdSafe([{ kind: 'http', method: 'GET', url: 'http://x/', authorization: 'Basic dXNlcjpwYXNz' }], PUBLISHABLE)
    expect(problems).toHaveLength(1)
  })

  it('SEC-10.3 global fetch: a POST and a token are refused before anything is sent, and fetch is restored', async () => {
    let received = 0
    const server = createServer((_req, res) => {
      received++
      res.end('ok')
    })
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`
    const original = globalThis.fetch
    const recorder = new Recorder(true, PUBLISHABLE)
    const restore = guardGlobalFetch(recorder)
    try {
      expect(globalThis.fetch).not.toBe(original)
      await expect(fetch(url, { method: 'POST', body: '{}' })).rejects.toThrow(/POST/)
      await expect(fetch(url, { headers: { Authorization: `Bearer ${userJwt}` } })).rejects.toThrow(/Authorization/)
      await expect(fetch(url, { headers: { apikey: serviceJwt } })).rejects.toThrow(/apikey/)
      await expect(fetch(new Request(url, { method: 'DELETE' }))).rejects.toThrow(/DELETE/)
      expect(received).toBe(0)
      expect((await fetch(url, { headers: { apikey: PUBLISHABLE } })).status).toBe(200)
      expect(received).toBe(1)
    } finally {
      restore()
      server.close()
    }
    expect(globalThis.fetch).toBe(original)
    expect(recorder.problems.length).toBeGreaterThanOrEqual(4)
  })

  it('SEC-10.3 a recorder that is not enabled records and refuses nothing', () => {
    const recorder = new Recorder(false, PUBLISHABLE)
    recorder.require({ kind: 'http', method: 'POST', url: 'http://x/' })
    expect(recorder.log).toHaveLength(1)
    expect(recorder.problems).toEqual([])
  })

  it('SEC-10.3 API request contexts: _innerFetch on the class is wrapped, so every shorthand and route.fetch() is covered', async () => {
    const sent: string[] = []
    type Options = { url?: string; method?: string; headers?: Record<string, string>; params?: Record<string, string>; request?: { url(): string; method(): string; headers(): Record<string, string> } }
    class FakeApiContext {
      _innerFetch(options: Options = {}) {
        sent.push(`${options.method ?? options.request?.method() ?? 'GET'} ${options.url ?? options.request?.url()}`)
        return Promise.resolve('sent')
      }
      fetch(url: string, options: Options = {}) {
        return this._innerFetch({ url, ...options })
      }
      get(url: string, options: Options = {}) {
        return this._innerFetch({ url, ...options, method: 'GET' })
      }
      post(url: string, options: Options = {}) {
        return this._innerFetch({ url, ...options, method: 'POST' })
      }
    }
    // What route.fetch() does: hands the intercepted browser request to the context's _innerFetch.
    const routeFetch = (ctx: FakeApiContext, method: string, overrides: Options = {}) =>
      ctx._innerFetch({ request: { url: () => 'http://x/routed', method: () => method, headers: () => ({}) }, ...overrides })
    const recorder = new Recorder(true, PUBLISHABLE)
    const restore = guardApiRequests(FakeApiContext.prototype as never, recorder)
    const ctx = new FakeApiContext()
    try {
      expect(await ctx.get('http://x/ok')).toBe('sent')
      await expect(ctx.post('http://x/bad')).rejects.toThrow(/POST/)
      await expect(ctx.fetch('http://x/t', { headers: { apikey: userJwt } })).rejects.toThrow(/apikey/)
      await expect(ctx.get('http://x/q', { params: { apikey: serviceJwt } })).rejects.toThrow(/apikey query parameter/)
      await expect(routeFetch(ctx, 'PUT')).rejects.toThrow(/PUT http:\/\/x\/routed/)
      await expect(routeFetch(ctx, 'GET', { method: 'DELETE' })).rejects.toThrow(/DELETE/)
      expect(await routeFetch(ctx, 'GET')).toBe('sent')
    } finally {
      restore()
    }
    expect(sent).toEqual(['GET http://x/ok', 'GET http://x/routed'])
    expect(new FakeApiContext()._innerFetch).toBe(FakeApiContext.prototype._innerFetch)
  })

  it('SEC-10.3 refuses to run when Playwright has no _innerFetch, rather than leave the guard off', () => {
    expect(() => guardApiRequests({} as never, new Recorder(true, PUBLISHABLE))).toThrow(/_innerFetch/)
  })

  it('SEC-10.3 browser contexts: every context a browser makes aborts a forbidden request and continues a read', async () => {
    type Handler = (route: { request(): { url(): string; method(): string; headers(): Record<string, string> }; abort(c?: string): Promise<void>; continue(): Promise<void> }) => Promise<void> | void
    const handlers: Handler[] = []
    const browser = {
      newContext: (_options?: Record<string, unknown>) => Promise.resolve({}),
    }
    const original = browser.newContext
    const recorder = new Recorder(true, PUBLISHABLE)
    const restore = guardBrowserContexts(browser, recorder, {
      route(this: unknown, _pattern: string, h: Handler) {
        handlers.push(h)
        return Promise.resolve()
      },
    } as never)
    await browser.newContext()
    await browser.newContext()
    expect(handlers).toHaveLength(2)
    const outcome = async (method: string, headers: Record<string, string> = {}) => {
      let result = ''
      await handlers[1]({
        request: () => ({ url: () => 'http://x/', method: () => method, headers: () => headers }),
        abort: (code) => ((result = `abort ${code}`), Promise.resolve()),
        continue: () => ((result = 'continue'), Promise.resolve()),
      })
      return result
    }
    expect(await outcome('GET')).toBe('continue')
    expect(await outcome('GET', { apikey: PUBLISHABLE })).toBe('continue')
    expect(await outcome('POST')).toBe('abort blockedbyclient')
    expect(await outcome('GET', { authorization: `Bearer ${userJwt}` })).toBe('abort blockedbyclient')
    expect(await outcome('GET', { apikey: serviceJwt })).toBe('abort blockedbyclient')
    expect(recorder.problems).toHaveLength(3)
    restore()
    expect(browser.newContext).toBe(original)
  })

  it('SEC-10.4 browser contexts: credential options are refused before a context is made, and service workers are blocked', async () => {
    const made: Record<string, unknown>[] = []
    const browser = { newContext: (options?: Record<string, unknown>) => (made.push(options ?? {}), Promise.resolve({})) }
    const recorder = new Recorder(true, PUBLISHABLE)
    const restore = guardBrowserContexts(browser, recorder, { route: () => Promise.resolve() } as never)
    try {
      await expect(browser.newContext({ extraHTTPHeaders: { Authorization: `Bearer ${userJwt}` } })).rejects.toThrow(/extraHTTPHeaders \(Authorization\)/)
      await expect(browser.newContext({ storageState: 'e2e/security/.auth/ann.json' })).rejects.toThrow(/storageState/)
      await expect(browser.newContext({ httpCredentials: { username: 'u', password: 'p' } })).rejects.toThrow(/httpCredentials/)
      expect(made).toEqual([])
      await browser.newContext({ locale: 'en-US' })
      expect(made).toEqual([{ locale: 'en-US', serviceWorkers: 'block' }])
    } finally {
      restore()
    }
  })

  it('SEC-10.4 context options: headers, credentials, storage state, client certificates and ignored certificate errors are each named', () => {
    expect(contextOptionProblems(undefined, 'x')).toEqual([])
    expect(contextOptionProblems({ extraHTTPHeaders: {}, clientCertificates: [], ignoreHTTPSErrors: false }, 'x')).toEqual([])
    const problems = contextOptionProblems({ extraHTTPHeaders: { apikey: 'k' }, httpCredentials: { username: 'a', password: 'b' }, storageState: {}, clientCertificates: [{}], ignoreHTTPSErrors: true }, 'the test options')
    expect(problems).toHaveLength(5)
    expect(problems.every((p) => p.startsWith('the test options sets'))).toBe(true)
  })

  it('SEC-10.4 playwright.request.newContext refuses credential options', async () => {
    const created: unknown[] = []
    class FakeApiRequest {
      newContext(options?: Record<string, unknown>) {
        created.push(options)
        return Promise.resolve('context')
      }
    }
    const recorder = new Recorder(true, PUBLISHABLE)
    const restore = guardApiRequestFactory(FakeApiRequest.prototype as never, recorder)
    try {
      await expect(new FakeApiRequest().newContext({ extraHTTPHeaders: { apikey: serviceJwt } })).rejects.toThrow(/extraHTTPHeaders/)
      expect(await new FakeApiRequest().newContext({ baseURL: 'http://x' })).toBe('context')
    } finally {
      restore()
    }
    expect(created).toEqual([{ baseURL: 'http://x' }])
  })

  it('SEC-10.3 reports session tokens and a stronger key in the URL query, and lets the publishable key through', () => {
    const at = (url: string): Access => ({ kind: 'http', method: 'GET', url })
    expect(checkProdSafe([at(`http://x/rest/v1/?apikey=${PUBLISHABLE}`), at('http://x/?select=*')], PUBLISHABLE)).toEqual([])
    expect(checkProdSafe([at(`http://x/rest/v1/?apikey=${serviceJwt}`)], PUBLISHABLE)[0]).toContain('apikey query parameter')
    expect(checkProdSafe([at('http://x/callback?access_token=abc')], PUBLISHABLE)[0]).toContain('access_token')
    expect(checkProdSafe([at('http://x/?REFRESH_TOKEN=abc')], PUBLISHABLE)[0]).toContain('refresh_token')
  })

  it('SEC-10.5 refused methods record the operation, reject, and come back on restore', async () => {
    class FakeContext {
      route() {
        return Promise.resolve('routed')
      }
    }
    const recorder = new Recorder(true, PUBLISHABLE)
    const restore = refuseMethods(FakeContext.prototype, ['route', 'notAMethod'], 'context', recorder)
    await expect(new FakeContext().route()).rejects.toThrow(/context\.route\(\) is not allowed/)
    expect(recorder.problems).toEqual(['uses context.route(), which a @prod-safe test may not'])
    restore()
    expect(await new FakeContext().route()).toBe('routed')
  })
})
