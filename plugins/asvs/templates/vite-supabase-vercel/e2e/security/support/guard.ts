// SEC-10.3 to SEC-10.5: the @prod-safe guard. A test tagged @prod-safe may only read and needs no
// signed-in user, so the weekly production run (SEC-11) can point it at production. The guard BLOCKS
// rather than reports: while such a test runs, every way the suite's fixtures and helpers send a
// request is wrapped so a forbidden request is recorded and refused before it leaves the machine:
//   - Node's global `fetch` (the suite's own helpers use it);
//   - every APIRequestContext (`request`, `page.request`, `context.request`, `playwright.request`
//     contexts) and `route.fetch()`, by wrapping the class's inner fetch, which all of them call;
//   - every page request of every context made through `browser.newContext` or `browser.newPage`
//     (the `context` and `page` fixtures use them), by a context route that aborts; WebSockets are
//     closed and service workers blocked, so no page request goes around that route;
//   - the `distFile` fixture, which refuses outright.
// And it refuses what would let a request carry more than the publishable key, or go around the
// wrappers: context options that add headers, credentials, cookies or certificates, or turn off
// certificate checks, and the setters that add them later (`setExtraHTTPHeaders`,
// `setHTTPCredentials`, `addCookies`); a test's own `route()` (and `unroute`, `routeFromHAR`, `routeWebSocket`);
// CDP sessions; launching or connecting another browser; context reuse.
// A context made through Playwright's private `_channel` objects, below the wrapped method, fails
// the test if it is still open at teardown.
// Still out of reach: a test that imports `node:fs`, `node:http` or another library and uses it
// itself, calls on Playwright's private `_channel` objects (such as a context's own header setter),
// and code outside a test (module code; in the production run `beforeAll`/`afterAll` throw, and the
// coverage check refuses them in the files that run loads). So the guard is a tripwire, not the boundary. The boundary is the production run's process,
// which holds only the app URL, the Supabase URL and the publishable key (SEC-11.2); reviewers keep
// @prod-safe tests to the fixtures and helpers. guard.test.ts proves the pure parts with fakes, and
// guard.spec.ts proves installGuards against a real browser.

export type Access =
  | { kind: 'http'; method: string; url: string; authorization?: string | null; apikey?: string | null }
  | { kind: 'file'; path: string }
  | { kind: 'operation'; what: string }

const READ_ONLY = new Set(['GET', 'HEAD', 'OPTIONS', 'TRACE'])

/** Query parameters that carry a signed-in session; a @prod-safe test never sends one. */
const TOKEN_PARAMS = ['access_token', 'refresh_token', 'id_token', 'provider_token', 'provider_refresh_token']

/** The credential in an Authorization header: what follows a scheme such as `Bearer`, or the whole value. */
function credential(authorization: string | null | undefined): string | null {
  const value = (authorization ?? '').trim()
  if (!value) return null
  const m = /^[A-Za-z][A-Za-z0-9_-]*\s+(\S.*)$/.exec(value)
  return m ? m[1] : value
}

/**
 * True for a credential that is more than the public one: anything other than the publishable key or
 * an anon-role JWT. That covers a signed-in user's token and a service-role key, in `Authorization`,
 * in `apikey` or in the URL. (The publishable key is allowed: every visitor's browser sends it.)
 */
export function isUserToken(value: string | null | undefined, publishableKey: string | undefined): boolean {
  const token = credential(value)
  if (!token) return false
  if (publishableKey && token === publishableKey) return false
  const payload = token.split('.')[1]
  if (token.startsWith('eyJ') && payload) {
    try {
      const role = (JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as { role?: unknown }).role
      if (role === 'anon') return false
    } catch {
      // Not a readable JWT: treat as a user token.
    }
  }
  return true
}

/** SEC-10.3: credentials in a URL's query: an `apikey` other than the publishable key, or any session token. */
function queryProblems(method: string, url: string, publishableKey: string | undefined): string[] {
  let params: URLSearchParams
  try {
    // Playwright passes a path relative to baseURL; the base here only lets the query be read.
    params = new URL(url, 'http://relative.invalid').searchParams
  } catch {
    return [`sends ${method} to ${url}, which is not a URL the guard can check`]
  }
  const problems: string[] = []
  for (const [name, value] of params) {
    const lower = name.toLowerCase()
    if (lower === 'apikey' && isUserToken(value, publishableKey)) problems.push(`sends ${method} ${url} with a token in the apikey query parameter (only the publishable key is allowed)`)
    if (TOKEN_PARAMS.includes(lower) && value) problems.push(`sends ${method} ${url} with a session token in the ${lower} query parameter`)
  }
  return problems
}

/** The problems with one access, each naming the request, file or operation. Empty when it is fine. */
export function problemsWith(a: Access, publishableKey?: string): string[] {
  if (a.kind === 'file') return [`reads a local file (${a.path})`]
  if (a.kind === 'operation') return [`uses ${a.what}, which a @prod-safe test may not`]
  const problems: string[] = []
  const method = a.method.toUpperCase()
  if (!READ_ONLY.has(method)) problems.push(`sends ${method} ${a.url}, which is not GET, HEAD, OPTIONS or TRACE`)
  if (isUserToken(a.authorization, publishableKey)) problems.push(`sends ${method} ${a.url} with a token in Authorization (a signed-in user's or another key; only the publishable key is allowed)`)
  if (isUserToken(a.apikey, publishableKey)) problems.push(`sends ${method} ${a.url} with a token in apikey (a signed-in user's or another key; only the publishable key is allowed)`)
  problems.push(...queryProblems(method, a.url, publishableKey))
  return problems
}

/** The problems with a @prod-safe test's recorded accesses. Empty when it is fine. */
export function checkProdSafe(log: Access[], publishableKey?: string): string[] {
  return log.flatMap((a) => problemsWith(a, publishableKey))
}

/** Context options a @prod-safe test may not set (SEC-10.4): they add credentials, or hide a certificate problem. */
export function contextOptionProblems(options: Record<string, unknown> | null | undefined, where: string): string[] {
  if (!options) return []
  const problems: string[] = []
  const headers = options.extraHTTPHeaders as Record<string, unknown> | undefined
  if (headers && Object.keys(headers).length) problems.push(`${where} sets extraHTTPHeaders (${Object.keys(headers).join(', ')})`)
  if (options.httpCredentials) problems.push(`${where} sets httpCredentials`)
  if (options.storageState) problems.push(`${where} sets storageState`)
  const certs = options.clientCertificates as unknown[] | undefined
  if (certs && certs.length) problems.push(`${where} sets clientCertificates`)
  if (options.ignoreHTTPSErrors) problems.push(`${where} sets ignoreHTTPSErrors`)
  return problems
}

/** Records accesses; when enabled (a @prod-safe test) it also refuses a forbidden one by throwing. */
export class Recorder {
  readonly log: Access[] = []
  readonly problems: string[] = []
  readonly enabled: boolean
  private readonly publishableKey: string | undefined
  constructor(enabled: boolean, publishableKey: string | undefined) {
    this.enabled = enabled
    this.publishableKey = publishableKey
  }

  /** Returns the problems with this access (empty when fine) and remembers them for the end-of-test check. */
  record(a: Access): string[] {
    this.log.push(a)
    if (!this.enabled) return []
    const found = problemsWith(a, this.publishableKey)
    this.problems.push(...found)
    return found
  }

  /** Like record, but throws before the access happens when it is forbidden. */
  require(a: Access): void {
    const found = this.record(a)
    if (found.length) throw new Error(`@prod-safe test blocked (SEC-10.3): ${found.join('; ')}`)
  }

  /** Records problems found outside an access (such as context options) and throws. */
  refuse(problems: string[]): void {
    if (!this.enabled || problems.length === 0) return
    this.problems.push(...problems)
    throw new Error(`@prod-safe test blocked (SEC-10.4): ${problems.join('; ')}`)
  }
}

type HeaderInit = ConstructorParameters<typeof Headers>[0]

function accessOf(url: string, method: string, headers: HeaderInit | undefined): Access {
  const h = new Headers(headers)
  return { kind: 'http', method, url, authorization: h.get('authorization'), apikey: h.get('apikey') }
}

/** Wraps `globalThis.fetch`; returns the function that puts the original back. */
export function guardGlobalFetch(recorder: Recorder, target: { fetch: typeof fetch } = globalThis): () => void {
  const original = target.fetch
  target.fetch = (async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
    const request = typeof input === 'object' && 'url' in input ? (input as Request) : null
    const url = request ? request.url : String(input)
    const method = init?.method ?? request?.method ?? 'GET'
    const headers = init?.headers ?? (request ? request.headers : undefined)
    recorder.require(accessOf(url, method, headers as HeaderInit))
    return original(input, init)
  }) as typeof fetch
  return () => {
    target.fetch = original
  }
}

/** The options Playwright's APIRequestContext._innerFetch takes, as far as the guard reads them. */
interface InnerFetchOptions {
  url?: string
  request?: { url(): string; method(): string; headers(): Record<string, string> }
  method?: string
  headers?: Record<string, string>
  params?: string | URLSearchParams | Record<string, string | number | boolean>
}

interface InnerFetchOwner {
  _innerFetch: (options?: InnerFetchOptions) => Promise<unknown>
}

/** The URL a fetch goes to once Playwright appends `params`. */
function withParams(url: string, params: InnerFetchOptions['params']): string {
  if (params === undefined) return url
  const extra = typeof params === 'string' ? new URLSearchParams(params) : params instanceof URLSearchParams ? params : new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)]))
  const s = extra.toString()
  if (!s) return url
  return `${url}${url.includes('?') ? '&' : '?'}${s}`
}

/**
 * Wraps `_innerFetch` on the APIRequestContext class (its prototype). Playwright's `fetch`, `get`,
 * `post` and the other shorthands call it, and so does `route.fetch()`, so `request`, `page.request`,
 * `context.request`, contexts from `playwright.request.newContext` and route fetches are all covered.
 * It reads the method, headers and URL (with `params`) the way Playwright does. Throws if Playwright
 * no longer has `_innerFetch`, so an upgrade cannot quietly leave the guard off. Returns the restore function.
 */
export function guardApiRequests(proto: InnerFetchOwner, recorder: Recorder): () => void {
  const original = proto._innerFetch
  if (typeof original !== 'function') throw new Error('Playwright\'s APIRequestContext has no _innerFetch: the @prod-safe guard must be updated for this Playwright version.')
  proto._innerFetch = async function (this: unknown, options: InnerFetchOptions = {}) {
    const url = withParams(options.url ?? options.request?.url() ?? '', options.params)
    const method = options.method || options.request?.method() || 'GET'
    const headers = options.headers || options.request?.headers() || {}
    recorder.require(accessOf(url, method, headers))
    return await original.call(this, options)
  }
  return () => {
    proto._innerFetch = original
  }
}

interface ContextFactory {
  newContext: (options?: Record<string, unknown>) => Promise<unknown>
}

/** Makes `playwright.request.newContext` (on its class) refuse options that add credentials (SEC-10.4). Returns the restore function. */
export function guardApiRequestFactory(proto: ContextFactory, recorder: Recorder): () => void {
  const original = proto.newContext
  proto.newContext = async function (this: unknown, options?: Record<string, unknown>) {
    recorder.refuse(contextOptionProblems(options, 'playwright.request.newContext'))
    return await original.call(this, options)
  }
  return () => {
    proto.newContext = original
  }
}

interface RoutableRequest {
  url(): string
  method(): string
  headers(): Record<string, string>
  allHeaders?(): Promise<Record<string, string>>
}
export interface GuardRoute {
  request(): RoutableRequest
  abort(code?: string): Promise<void>
  continue(): Promise<void>
}
type RouteFn = (this: unknown, url: string, handler: (route: GuardRoute) => Promise<void> | void) => Promise<void>
type WebSocketRouteFn = (this: unknown, url: RegExp, handler: (ws: { url(): string; close(): Promise<void> }) => Promise<void> | void) => Promise<void>
interface BrowserLike {
  newContext: (options?: Record<string, unknown>) => Promise<unknown>
  contexts?: () => object[]
}

/** The originals the browser-context guard routes with, saved before the test's own routing is refused. */
export interface RouteOriginals {
  route: RouteFn
  routeWebSocket?: WebSocketRouteFn
}

/**
 * Makes every context the browser makes refuse credential options, block service workers, close
 * WebSockets and abort a forbidden request before it is sent. installGuards wraps Playwright's
 * `_innerNewContext`, which `newContext`, `newPage` (and so the `context` and `page` fixtures) and
 * context reuse all go through. A context made below that, through Playwright's private `_channel`
 * protocol objects, is not wrapped; installGuards fails the test when one is left open at teardown.
 * Each context this wrapper makes is added to `made`. Returns the restore function.
 */
export function guardBrowserContexts(browser: BrowserLike, recorder: Recorder, originals: RouteOriginals, method: 'newContext' | '_innerNewContext' = 'newContext', made?: WeakSet<object>): () => void {
  const target = browser as unknown as Record<string, (options?: Record<string, unknown>, ...rest: unknown[]) => Promise<unknown>>
  const original = target[method]
  const own = Object.hasOwn(browser, method)
  target[method] = async (options?: Record<string, unknown>, ...rest: unknown[]) => {
    recorder.refuse(contextOptionProblems(options, 'browser.newContext'))
    const context = await original.call(browser, { ...options, serviceWorkers: 'block' }, ...rest)
    made?.add(context as object)
    await originals.route.call(context, '**/*', async (route) => {
      const r = route.request()
      const headers = r.allHeaders ? await r.allHeaders() : r.headers()
      const found = recorder.record(accessOf(r.url(), r.method(), headers))
      if (found.length) await route.abort('blockedbyclient')
      else await route.continue()
    })
    if (originals.routeWebSocket) {
      await originals.routeWebSocket.call(context, /.*/, async (ws) => {
        recorder.record({ kind: 'operation', what: `a WebSocket to ${ws.url()}` })
        await ws.close()
      })
    }
    return context
  }
  return () => {
    if (own) target[method] = original
    else delete target[method]
  }
}

/** Replaces each named method on `target` with one that refuses; returns the restore function. Methods the target lacks are skipped. */
export function refuseMethods(target: object, names: string[], label: string, recorder: Recorder): () => void {
  const t = target as Record<string, unknown>
  const saved: [string, unknown, boolean][] = []
  for (const name of names) {
    if (typeof t[name] !== 'function') continue
    saved.push([name, t[name], Object.hasOwn(t, name)])
    t[name] = () => {
      recorder.record({ kind: 'operation', what: `${label}.${name}()` })
      return Promise.reject(new Error(`@prod-safe test blocked (SEC-10.5): ${label}.${name}() is not allowed`))
    }
  }
  return () => {
    for (const [name, fn, own] of saved.reverse()) {
      if (own) t[name] = fn
      else delete t[name]
    }
  }
}

/** What installGuards needs: the worker's browser and Playwright's `request` (the APIRequest object). */
export interface GuardTargets {
  browser: BrowserLike & { browserType(): object }
  apiRequest: { newContext(options?: Record<string, unknown>): Promise<{ dispose(): Promise<void> }> }
}

/**
 * Installs every wrapper for one @prod-safe test (SEC-10.3 to SEC-10.5) and returns the function
 * that removes them all. The prototypes are read from real objects, so the guard follows the classes
 * Playwright actually uses.
 */
export async function installGuards(recorder: Recorder, { browser, apiRequest }: GuardTargets): Promise<() => void> {
  const restores: (() => void)[] = []
  const restoreAll = () => {
    for (const restore of restores.reverse()) restore()
  }
  try {
    // The classes behind a context and a page, from a throwaway context made before anything is wrapped.
    const probe = (await browser.newContext()) as { newPage(): Promise<object>; close(): Promise<void> }
    const page = await probe.newPage()
    const contextProto = Object.getPrototypeOf(probe) as Record<string, unknown>
    const pageProto = Object.getPrototypeOf(page) as Record<string, unknown>
    await probe.close()
    // The one APIRequestContext class behind `request`, `page.request`, `context.request` and route.fetch().
    const api = await apiRequest.newContext()
    const apiProto = Object.getPrototypeOf(api) as InnerFetchOwner
    await api.dispose()

    const originals: RouteOriginals = { route: contextProto.route as RouteFn, routeWebSocket: contextProto.routeWebSocket as WebSocketRouteFn | undefined }
    restores.push(guardGlobalFetch(recorder))
    restores.push(guardApiRequests(apiProto, recorder))
    restores.push(guardApiRequestFactory(Object.getPrototypeOf(apiRequest) as ContextFactory, recorder))
    if (typeof (browser as unknown as Record<string, unknown>)._innerNewContext !== 'function') throw new Error('Playwright\'s Browser has no _innerNewContext: the @prod-safe guard must be updated for this Playwright version.')
    // Contexts open before the test (none, normally) are left alone; any other context still open at
    // teardown that the wrapper did not make was built through Playwright's private protocol layer.
    const before = new Set(browser.contexts?.() ?? [])
    const made = new WeakSet<object>()
    restores.push(guardBrowserContexts(browser, recorder, originals, '_innerNewContext', made))
    restores.push(() => {
      for (const context of browser.contexts?.() ?? []) {
        if (!before.has(context) && !made.has(context)) recorder.record({ kind: 'operation', what: 'a browser context made around the guard (through Playwright internals)' })
      }
    })
    const routing = ['route', 'unroute', 'unrouteAll', 'routeFromHAR', 'routeWebSocket']
    // Credentials added to a context after it is made reach its requests inside Playwright, past every wrapper.
    const credentials = ['setExtraHTTPHeaders', 'setHTTPCredentials', 'addCookies', 'setStorageState']
    restores.push(refuseMethods(contextProto, [...routing, ...credentials, 'newCDPSession'], 'context', recorder))
    restores.push(refuseMethods(pageProto, [...routing, 'setExtraHTTPHeaders'], 'page', recorder))
    restores.push(refuseMethods(browser, ['newBrowserCDPSession', '_newContextForReuse'], 'browser', recorder))
    restores.push(refuseMethods(Object.getPrototypeOf(browser.browserType()) as object, ['launch', 'launchPersistentContext', 'launchServer', 'connect', 'connectOverCDP'], 'browserType', recorder))
  } catch (err) {
    restoreAll()
    throw err
  }
  return restoreAll
}
