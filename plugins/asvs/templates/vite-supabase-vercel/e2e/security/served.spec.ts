// Group 1: served pages and configuration (SEC-3). Run against the local server (scripts/serve-dist.mjs)
// that applies vercel.json, so they prove the configuration and the built files, not Vercel itself.
// The @prod-safe tests also run against production every week (SEC-11, playwright.production.config.ts).
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { substituteSupabaseHost, vercelHeaders } from '../../scripts/serve-dist.mjs'
import { expect, test } from './support/test.ts'

const READ_ONLY = '@prod-safe'

async function appPaths(request: import('@playwright/test').APIRequestContext) {
  const html = await (await request.get('/')).text()
  const script = /src="(\/assets\/[^"]+\.js)"/.exec(html)?.[1]
  const style = /href="(\/assets\/[^"]+\.css)"/.exec(html)?.[1]
  expect(script, 'index.html names a script under /assets/').toBeTruthy()
  expect(style, 'index.html names a stylesheet under /assets/').toBeTruthy()
  return { script: script!, style: style! }
}

test.describe('SEC-3 served pages carry the production headers and expose nothing extra', () => {
  test(
    'SEC-3.1 Headers on every response type',
    { tag: [READ_ONLY, '@asvs-3.2.1', '@asvs-3.4.3', '@asvs-3.4.4', '@asvs-3.4.5', '@asvs-3.4.6', '@asvs-3.7.1', '@asvs-4.1.1'] },
    async ({ request }) => {
      const { script, style } = await appPaths(request)
      // TODO(asvs): one response of each type the host serves, and (below) the header values this project's host configuration sends.
      const responses = [
        { path: '/', status: 200, type: /^text\/html/ },
        // Vercel names scripts application/javascript, the local server text/javascript: both are JavaScript.
        { path: script, status: 200, type: /^(text|application)\/javascript/ },
        { path: style, status: 200, type: /^text\/css/ },
        { path: '/manifest.webmanifest', status: 200, type: /^application\/manifest\+json/ },
        { path: '/no-such-page-d41d8c', status: 404, type: /^text\/plain/ },
      ]
      for (const r of responses) {
        const res = await request.get(r.path)
        const where = `${r.path} (${res.status()})`
        expect(res.status(), where).toBe(r.status)
        const h = res.headers()
        // 3.2.1: the browser is told what each response is and may not guess otherwise.
        expect(h['content-type'], where).toMatch(r.type)
        // 4.1.1: text responses name their character set.
        if (/^text\//.test(h['content-type'])) expect(h['content-type'], where).toMatch(/charset=utf-8/i)
        expect(h['x-content-type-options'], where).toBe('nosniff')
        expect(h['referrer-policy'], where).toBe('strict-origin-when-cross-origin')
        expect(h['x-frame-options'], where).toBe('DENY')
        expect(h['permissions-policy'], where).toBe('camera=(), microphone=(), geolocation=()')
        const csp = h['content-security-policy']
        expect(csp, where).toContain("default-src 'self'")
        expect(csp, where).toContain("script-src 'self'")
        expect(csp, where).toContain("object-src 'none'") // 3.7.1: no plugins
        expect(csp, where).toContain("base-uri 'self'")
        expect(csp, where).toContain("frame-ancestors 'none'")
        expect(csp, where).not.toMatch(/unsafe-(inline|eval)/)
      }
    },
  )

  test('SEC-3.2 Tested policy is production\'s policy', async ({ request }) => {
    const config = JSON.parse(readFileSync(join(import.meta.dirname, '..', '..', 'vercel.json'), 'utf8'))
    const expected = vercelHeaders(config)
    const res = await request.get('/')
    const supabaseOrigin = new URL(process.env.SUPABASE_URL!).origin
    expect(res.headers()['content-security-policy']).toBe(substituteSupabaseHost(expected['Content-Security-Policy'], supabaseOrigin))
    // The headers other than the policy are served exactly as vercel.json lists them.
    for (const [key, value] of Object.entries(expected)) {
      if (key === 'Content-Security-Policy') continue
      expect(res.headers()[key.toLowerCase()], key).toBe(value)
    }
  })

  test('SEC-3.3 Nothing extra is served', { tag: [READ_ONLY, '@asvs-13.4.1', '@asvs-13.4.3'] }, async ({ request }) => {
    const { script, style } = await appPaths(request)
    const forbidden = ['/.git/config', '/.git/HEAD', '/.env', '/.env.local', `${script}.map`, `${style}.map`, '/assets/', '/assets']
    for (const path of forbidden) {
      const res = await request.get(path)
      expect(res.status(), `${path} must not be served`).toBe(404)
      // A yes or no, so a failure never prints what production sent back.
      const body = await res.text()
      expect(/Index of|<a href=|\[core\]|sourceMappingURL|VITE_|SUPABASE/i.test(body), `${path} must not list or return files`).toBe(false)
    }
    for (const path of ['/', script, '/no-such-page-d41d8c']) {
      const h = (await request.get(path)).headers()
      // A `server: Vercel` is fine; a version number in a banner is not.
      for (const name of ['server', 'x-powered-by', 'x-aspnet-version', 'x-aspnetmvc-version', 'x-generator']) {
        expect(h[name] ?? '', `${path} must not announce a version in ${name}`).not.toMatch(/\d+\.\d+/)
      }
    }
    // The bundle itself names no source map.
    const js = await (await request.get(script)).text()
    expect(/sourceMappingURL=/.test(js), 'the bundle must not name a source map').toBe(false)
  })

  test('SEC-3.4 TRACE is refused', { tag: [READ_ONLY, '@asvs-13.4.4'] }, async ({ request }) => {
    const res = await request.fetch('/', { method: 'TRACE', headers: { 'X-Echo-Probe': 'trace-probe-7f3a' } })
    expect(res.ok()).toBe(false)
    expect((await res.text()).includes('trace-probe-7f3a'), 'TRACE must not echo the request').toBe(false)
    expect(res.headers()['content-type'] ?? '').not.toMatch(/message\/http/)
  })
})
