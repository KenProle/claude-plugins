// The @prod-safe guard against a real browser and Playwright's real request classes (SEC-10.3 to
// SEC-10.5). guard.test.ts proves the pure parts with fakes; this proves that installGuards, as the
// suite's fixture calls it, reaches the objects Playwright really uses. Local stack only.
import { request as playwrightRequest } from '@playwright/test'
import { installGuards, Recorder, type GuardTargets } from './support/guard.ts'
import { expect, test } from './support/test.ts'

const PUBLISHABLE = process.env.SUPABASE_PUBLISHABLE_KEY
const serviceJwt = `eyJhbGciOiJIUzI1NiJ9.${Buffer.from(JSON.stringify({ role: 'service_role' })).toString('base64url')}.sig`

test.describe('SEC-10 the read-only guard', () => {
  test('SEC-10.3 A test tagged @prod-safe runs with the guard on', { tag: ['@prod-safe'] }, async ({ recorder, request }) => {
    expect(recorder.enabled).toBe(true)
    expect((await request.get('/')).status()).toBe(200)
    expect(recorder.log.some((a) => a.kind === 'http' && a.method === 'GET')).toBe(true)
  })

  test('SEC-10.3 A test without the tag runs with the guard off', async ({ recorder }) => {
    expect(recorder.enabled).toBe(false)
  })

  test('SEC-10.3 SEC-10.4 SEC-10.5 installGuards blocks every route of a real browser and request context', async ({ browser, request, baseURL }) => {
    // A context with its own route, made before the guard, to prove route.fetch() is covered too.
    const routeFetchErrors: string[] = []
    const before = await browser.newContext()
    await before.route('**/route-fetch-probe', async (route) => {
      try {
        await route.fetch({ method: 'POST' })
        routeFetchErrors.push('sent')
      } catch (err) {
        routeFetchErrors.push(String(err))
      }
      await route.abort()
    })
    const beforePage = await before.newPage()

    const recorder = new Recorder(true, PUBLISHABLE)
    const restore = await installGuards(recorder, { browser, apiRequest: playwrightRequest } as unknown as GuardTargets)
    try {
      // APIRequestContext: the `request` fixture, made before the guard, is covered through its class.
      await expect(request.post('/')).rejects.toThrow(/@prod-safe test blocked.*POST/)
      await expect(request.get('/', { headers: { apikey: serviceJwt } })).rejects.toThrow(/apikey/)
      await expect(request.get('/', { params: { apikey: serviceJwt } })).rejects.toThrow(/apikey query parameter/)
      await expect(request.get('/?access_token=abc')).rejects.toThrow(/access_token/)
      expect((await request.get('/')).status()).toBe(200)

      // route.fetch() from a route made before the guard.
      await beforePage.goto('/route-fetch-probe').catch(() => {})
      expect(routeFetchErrors).toHaveLength(1)
      expect(routeFetchErrors[0]).toMatch(/@prod-safe test blocked.*POST/)

      // Global fetch.
      await expect(fetch(`${baseURL}/`, { method: 'DELETE' })).rejects.toThrow(/DELETE/)

      // New contexts: credential options are refused; a plain context aborts a forbidden page request.
      await expect(playwrightRequest.newContext({ extraHTTPHeaders: { Authorization: `Bearer ${serviceJwt}` } })).rejects.toThrow(/extraHTTPHeaders/)
      await expect(browser.newContext({ storageState: { cookies: [], origins: [] } })).rejects.toThrow(/storageState/)
      await expect(browser.newContext({ httpCredentials: { username: 'u', password: 'p' } })).rejects.toThrow(/httpCredentials/)
      const context = await browser.newContext()
      const page = await context.newPage()
      await page.goto('/')
      const outcome = (init: RequestInit) => page.evaluate((i) => fetch('/manifest.webmanifest', i).then(() => 'sent', () => 'blocked'), init as never)
      expect(await outcome({ method: 'GET' })).toBe('sent')
      expect(await outcome({ method: 'POST', body: '{}' })).toBe('blocked')
      expect(await outcome({ headers: { Authorization: `Bearer ${serviceJwt}` } })).toBe('blocked')
      // A WebSocket is closed before it reaches any server.
      const ws = await page.evaluate(
        () =>
          new Promise<string>((resolve) => {
            const socket = new WebSocket(`ws://${location.host}/ws-probe`)
            socket.onopen = () => resolve('open')
            socket.onclose = () => resolve('closed')
            setTimeout(() => resolve('timeout'), 5000)
          }),
      )
      expect(['closed', 'open']).toContain(ws)
      await expect.poll(() => recorder.problems.some((p) => p.includes('a WebSocket'))).toBe(true)

      // The test's own routing, CDP and other browsers are refused.
      await expect(page.route('**/*', (r) => r.continue())).rejects.toThrow(/page\.route\(\) is not allowed/)
      await expect(context.route('**/*', (r) => r.continue())).rejects.toThrow(/context\.route\(\) is not allowed/)
      await expect(context.unrouteAll()).rejects.toThrow(/context\.unrouteAll\(\) is not allowed/)
      await expect(context.newCDPSession(page)).rejects.toThrow(/newCDPSession/)
      await expect(browser.newBrowserCDPSession()).rejects.toThrow(/newBrowserCDPSession/)
      await expect(browser.browserType().launch()).rejects.toThrow(/browserType\.launch\(\) is not allowed/)
      // Credentials added after a context exists, and the private path every context goes through.
      await expect(context.setExtraHTTPHeaders({ Authorization: `Bearer ${serviceJwt}` })).rejects.toThrow(/context\.setExtraHTTPHeaders\(\) is not allowed/)
      await expect(page.setExtraHTTPHeaders({ apikey: serviceJwt })).rejects.toThrow(/page\.setExtraHTTPHeaders\(\) is not allowed/)
      await expect(context.setHTTPCredentials({ username: 'u', password: 'p' })).rejects.toThrow(/setHTTPCredentials/)
      await expect(context.addCookies([{ name: 'sb', value: 'x', url: baseURL! }])).rejects.toThrow(/addCookies/)
      await expect(browser.newPage({ extraHTTPHeaders: { apikey: serviceJwt } })).rejects.toThrow(/extraHTTPHeaders/)
      const inner = (browser as unknown as { _innerNewContext(o: object, forReuse: boolean): Promise<unknown> })._innerNewContext
      await expect(inner.call(browser, { httpCredentials: { username: 'u', password: 'p' } }, false)).rejects.toThrow(/httpCredentials/)
      await context.close()
    } finally {
      restore()
      await before.close()
    }

    // Each refusal was recorded, and everything works again once the guard is removed.
    for (const expected of ['POST', 'apikey', 'access_token', 'DELETE', 'extraHTTPHeaders', 'storageState', 'httpCredentials', 'page.route()', 'context.route()', 'newCDPSession', 'browserType.launch()', 'context.setExtraHTTPHeaders()', 'page.setExtraHTTPHeaders()', 'context.setHTTPCredentials()', 'context.addCookies()']) {
      expect(recorder.problems.some((p) => p.includes(expected)), `a problem names ${expected}`).toBe(true)
    }
    expect(typeof (await request.post('/')).status()).toBe('number')
    const plain = await browser.newContext()
    await plain.route('**/*', (r) => r.continue())
    await plain.close()
  })

  test('SEC-10.4 a context made through Playwright internals, around the guard, fails the test', async ({ browser }) => {
    const recorder = new Recorder(true, PUBLISHABLE)
    const restore = await installGuards(recorder, { browser, apiRequest: playwrightRequest } as unknown as GuardTargets)
    // Below the wrapped client method: the private protocol object makes a context with no guard route.
    const channel = (browser as unknown as { _channel: { newContext(o: object): Promise<{ context: unknown }> } })._channel
    await channel.newContext({})
    const sneaky = browser.contexts().at(-1)!
    try {
      restore()
      expect(recorder.problems.some((p) => p.includes('a browser context made around the guard')), recorder.problems.join('; ')).toBe(true)
    } finally {
      await sneaky.close()
    }
  })
})
