// Checks only production can answer (SEC-11.4, SEC-11.5): what Vercel adds over https, and the bundle
// production really serves. Run only by the weekly production run (playwright.production.config.ts);
// the local `security` project ignores this file, because the local server has no TLS. @prod-safe:
// GET requests with no credential.
import { scriptPaths } from '../../scripts/production-target.mjs'
import { publicStackFromEnv } from './support/stack.ts'
import { expect, test } from './support/test.ts'

const READ_ONLY = '@prod-safe'
const ONE_YEAR = 31_536_000

/** The role claim of every JWT-shaped string in the text. */
function jwtRoles(text: string): string[] {
  const roles: string[] = []
  for (const m of text.matchAll(/eyJ[A-Za-z0-9_-]{5,}\.([A-Za-z0-9_-]{5,})\.[A-Za-z0-9_-]{5,}/g)) {
    try {
      const role = (JSON.parse(Buffer.from(m[1], 'base64url').toString('utf8')) as { role?: string }).role
      if (role) roles.push(role)
    } catch {
      // Not a JWT payload.
    }
  }
  return roles
}

test.describe('SEC-11 a weekly read-only run checks production', () => {
  test('SEC-11.4 Production answers only over trusted https, with HSTS', { tag: [READ_ONLY, '@asvs-3.4.1', '@asvs-12.2.2'] }, async ({ request, baseURL }) => {
    const app = new URL(baseURL!)
    // 12.2.2: these requests validate certificates (ignoreHTTPSErrors is refused by the guard), so a
    // certificate that is not publicly trusted fails them.
    for (const path of ['/', '/manifest.webmanifest', '/no-such-page-d41d8c']) {
      const res = await request.get(path)
      const hsts = res.headers()['strict-transport-security'] ?? ''
      const maxAge = Number(/max-age=(\d+)/i.exec(hsts)?.[1] ?? 0)
      expect(maxAge, `${path}: HSTS max-age in "${hsts}"`).toBeGreaterThanOrEqual(ONE_YEAR)
      expect(hsts, `${path}: HSTS covers subdomains`).toMatch(/includeSubDomains/i)
    }
    const supabase = await fetch(`${publicStackFromEnv().url}/rest/v1/`, { method: 'GET' })
    expect(supabase.status, 'the Supabase API answers over https with a trusted certificate').toBeGreaterThanOrEqual(200)

    // Plain http is never served: it redirects to the same address over https.
    const plain = await request.get(`http://${app.host}/`, { maxRedirects: 0 })
    expect([301, 302, 307, 308], `http:// answered ${plain.status()}`).toContain(plain.status())
    expect(plain.headers()['location'] ?? '').toMatch(new RegExp(`^https://${app.host.replace(/\./g, '\\.')}/`))
  })

  test('SEC-11.5 The bundle production serves holds no secret', { tag: [READ_ONLY] }, async ({ request }) => {
    const html = await (await request.get('/')).text()
    const paths = ['/', ...scriptPaths(html), ...[...html.matchAll(/href="(\/assets\/[\w.-]+\.css)"/g)].map((m) => m[1]), '/manifest.webmanifest']
    expect(paths.some((p) => p.endsWith('.js')), 'index.html loads a script').toBe(true)
    const { publishableKey } = publicStackFromEnv()
    let sawPublishableKey = false
    for (const path of paths) {
      const res = await request.get(path)
      expect(res.status(), path).toBe(200)
      const text = await res.text()
      expect(jwtRoles(text).filter((r) => r !== 'anon'), `${path} holds a JWT with a role other than anon`).toEqual([])
      // Booleans, not toMatch: a failure must not print the bundle (or the key) into the log.
      expect(/sb_secret_[A-Za-z0-9_-]+/.test(text), `${path} holds a secret key`).toBe(false)
      expect(/-----BEGIN [A-Z ]*PRIVATE KEY-----/.test(text), `${path} holds a private key block`).toBe(false)
      if (text.includes(publishableKey)) sawPublishableKey = true
    }
    expect(sawPublishableKey, 'the scan read the bundle the run took the publishable key from').toBe(true)
  })
})
