// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { childEnv, looksSecret, productionAppOrigin, publicConfigFrom, readPublicConfig, scriptPaths, secretsInEnv, tlsOverrides } from './production-target.mjs'
import { asvsIds, summarise } from './production-check-summary.mjs'

const jwt = (payload) => `eyJhbGciOiJIUzI1NiJ9.${Buffer.from(JSON.stringify(payload)).toString('base64url')}.sig`
const URL_A = 'https://abcdefghijklmnopqrst.supabase.co'
const KEY_A = 'sb_publishable_madeUpKey_0123456789'

describe('production run target', () => {
  it('SEC-11.2 finds secrets by name and by shape, and names only the variable', () => {
    const env = {
      PATH: '/usr/bin',
      SUPABASE_SERVICE_ROLE_KEY: 'anything',
      SOME_KEY: 'sb_secret_abc123',
      TOKEN: jwt({ role: 'service_role' }),
      DB: 'postgresql://postgres.ref:hunter2@aws-0.pooler.supabase.com:5432/postgres',
      PAT: 'sbp_0123456789abcdef0123456789abcdef',
      PUBLIC: KEY_A,
      ANON: jwt({ role: 'anon' }),
      EMPTY: '',
    }
    expect(secretsInEnv(env)).toEqual(['DB', 'PAT', 'SOME_KEY', 'SUPABASE_SERVICE_ROLE_KEY', 'TOKEN'])
    expect(looksSecret(KEY_A)).toBe(false)
    expect(looksSecret('postgresql://localhost/db')).toBe(false)
    expect(looksSecret('http://user:pass@proxy.example:3128')).toBe(true)
    expect(looksSecret('http://proxy.example:3128')).toBe(false)
    expect(looksSecret('https://TOKEN@proxy.example')).toBe(true)
    expect(looksSecret('http://:pass@proxy.example')).toBe(true)
    expect(looksSecret('https://example.com/path@thing')).toBe(false)
    expect(tlsOverrides({ NODE_EXTRA_CA_CERTS: '/ca.pem', NODE_TLS_REJECT_UNAUTHORIZED: '0' })).toEqual(['NODE_EXTRA_CA_CERTS', 'NODE_TLS_REJECT_UNAUTHORIZED'])
    expect(tlsOverrides({ NODE_TLS_REJECT_UNAUTHORIZED: '1' })).toEqual([])
  })

  it('SEC-11.1 the production address must be https and not local', () => {
    expect(productionAppOrigin('https://app.example.test/some/path')).toBe('https://app.example.test')
    expect(() => productionAppOrigin('http://app.example.test')).toThrow(/https/)
    expect(() => productionAppOrigin('https://localhost:4173')).toThrow(/local/)
    expect(() => productionAppOrigin(undefined)).toThrow(/not a valid URL/)
  })

  it('SEC-11.1 reads the scripts index.html loads and preloads', () => {
    const html = '<script type="module" crossorigin src="/assets/index-AbC1.js"></script><link rel="modulepreload" crossorigin href="/assets/vendor-x_y.js"><link rel="stylesheet" href="/assets/index.css"><script src="https://evil.example/x.js"></script>'
    expect(scriptPaths(html)).toEqual(['/assets/index-AbC1.js', '/assets/vendor-x_y.js'])
  })

  it('SEC-11.1 takes exactly one Supabase URL and one publishable key from the bundle', () => {
    expect(publicConfigFrom([`const u="${URL_A}",k="${KEY_A}";`, `again("${URL_A}")`])).toEqual({ supabaseUrl: URL_A, publishableKey: KEY_A })
    expect(() => publicConfigFrom([`"${KEY_A}"`])).toThrow(/one Supabase project URL.*found 0/)
    expect(() => publicConfigFrom([`"${URL_A}" "https://zzzzzzzzzzzzzzzzzzzz.supabase.co" "${KEY_A}"`])).toThrow(/found 2/)
    expect(() => publicConfigFrom([`"${URL_A}" "${KEY_A}" "sb_publishable_anotherKey_9876543210"`])).toThrow(/one publishable key.*found 2/)
  })

  it('SEC-11.1 reads the public values with GET requests and no credential', async () => {
    const calls = []
    const fakeFetch = async (url, init) => {
      calls.push({ url, method: init.method, headers: init.headers })
      const body = url.endsWith('/') ? '<script type="module" src="/assets/index-1.js"></script>' : `x("${URL_A}","${KEY_A}")`
      return { ok: true, status: 200, text: async () => body }
    }
    expect(await readPublicConfig('https://app.example.test', fakeFetch)).toEqual({ supabaseUrl: URL_A, publishableKey: KEY_A })
    expect(calls).toEqual([
      { url: 'https://app.example.test/', method: 'GET', headers: undefined },
      { url: 'https://app.example.test/assets/index-1.js', method: 'GET', headers: undefined },
    ])
  })

  it('SEC-11.1 refuses a redirect to another origin and a response over 5 MB, counted as it arrives', async () => {
    const redirected = async () => ({ ok: true, status: 200, url: 'https://elsewhere.example/', text: async () => '' })
    await expect(readPublicConfig('https://app.example.test', redirected)).rejects.toThrow(/another origin/)
    const declared = async (url) => ({ ok: true, status: 200, url, headers: new Headers({ 'content-length': '6000000' }), text: async () => '' })
    await expect(readPublicConfig('https://app.example.test', declared)).rejects.toThrow(/larger than/)
    let cancelled = false
    const big = new Uint8Array(1_000_000)
    const streamed = async (url) => {
      let sent = 0
      const body = new ReadableStream({
        pull(controller) {
          sent++
          controller.enqueue(big)
        },
        cancel() {
          cancelled = true
        },
      })
      return { ok: true, status: 200, url, headers: new Headers(), body, sentChunks: () => sent }
    }
    await expect(readPublicConfig('https://app.example.test', streamed)).rejects.toThrow(/more than 5000000 bytes/)
    expect(cancelled).toBe(true)
  })

  it('SEC-11.7 names the settings that change which certificates Node trusts', () => {
    expect(tlsOverrides({ NODE_OPTIONS: '--max-old-space-size=4096 --use-system-ca' })).toEqual(['NODE_OPTIONS'])
    expect(tlsOverrides({ NODE_OPTIONS: '--use-openssl-ca', SSL_CERT_FILE: '/ca.pem', SSL_CERT_DIR: '/certs' })).toEqual(['NODE_OPTIONS', 'SSL_CERT_FILE', 'SSL_CERT_DIR'])
    expect(tlsOverrides({ NODE_OPTIONS: '--max-old-space-size=4096' })).toEqual([])
    expect(tlsOverrides({ NODE_OPTIONS: '"--use-system-ca"' })).toEqual(['NODE_OPTIONS'])
    expect(tlsOverrides({ NODE_USE_SYSTEM_CA: '1', OPENSSL_CONF: '/etc/ssl/x.cnf' })).toEqual(['NODE_USE_SYSTEM_CA', 'OPENSSL_CONF'])
  })

  it('SEC-11.2 the Playwright process gets paths and the three public values, nothing else', () => {
    const env = childEnv({ PATH: '/usr/bin', HOME: '/home/u', SUPABASE_SERVICE_ROLE_KEY: 'x', GITHUB_TOKEN: 'ghs_x', NODE_EXTRA_CA_CERTS: '/tmp/proxy-ca.pem', OTHER: 'y' }, { appOrigin: 'https://app.example.test', supabaseUrl: URL_A, publishableKey: KEY_A })
    expect(env).toEqual({ PATH: '/usr/bin', HOME: '/home/u', SECURITY_TARGET: 'production', SECURITY_APP_URL: 'https://app.example.test', SUPABASE_URL: URL_A, SUPABASE_PUBLISHABLE_KEY: KEY_A })
    expect(secretsInEnv(env)).toEqual([])
  })
})

describe('production run summary', () => {
  const report = {
    stats: { unexpected: 1 },
    suites: [
      {
        suites: [
          {
            specs: [
              { title: 'SEC-11.4 Production answers only over trusted https, with HSTS', file: 'production.spec.ts', tags: ['@prod-safe', '@asvs-3.4.1', '@asvs-12.2.2'], tests: [{ status: 'unexpected' }] },
              { title: 'SEC-3.4 TRACE is refused', file: 'served.spec.ts', tags: ['@prod-safe'], tests: [{ status: 'flaky' }] },
              { title: 'SEC-3.3 Nothing extra is served', file: 'served.spec.ts', tags: ['@prod-safe', '@asvs-13.4.1'], tests: [{ status: 'expected' }] },
            ],
          },
        ],
      },
    ],
  }

  it('SEC-11.3 names failed and retried tests with their ASVS ids', () => {
    const md = summarise(report)
    expect(md).toContain('ran 3 tests: 1 failed, 1 passed only on retry')
    expect(md).toContain('- `SEC-11.4 Production answers only over trusted https, with HSTS` (`e2e/security/production.spec.ts`): ASVS 3.4.1, 12.2.2')
    expect(md).toContain('Passed only on retry:\n\n- `SEC-3.4 TRACE is refused` (`e2e/security/served.spec.ts`)')
    expect(md).not.toContain('SEC-3.3')
    expect(asvsIds(['@prod-safe', '@asvs-3.4.1', 'asvs-1.2.3'])).toEqual(['3.4.1', '1.2.3'])
  })

  it('SEC-11.3 says so when no test ran', () => {
    expect(summarise(null)).toMatch(/stopped before any test ran/)
  })
})
