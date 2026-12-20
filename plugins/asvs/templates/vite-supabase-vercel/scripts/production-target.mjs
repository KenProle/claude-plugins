// The production target of the weekly read-only security run (SEC-11). Plain functions so
// scripts/production-target.test.mjs can prove them with fakes; scripts/security-tests-production.mjs
// and e2e/security/support/production.ts use them.
//
// The run is given only the production app's address. It reads the Supabase URL and the publishable
// key from the app's own JavaScript, exactly as any visitor's browser gets them, so it never needs a
// configured secret and the key the guard lets through is the one production really ships.

/** The spec files the production run loads (playwright.production.config.ts). Their module code and hooks run outside the guard, so the coverage check refuses beforeAll/afterAll in them. */
export const PRODUCTION_SPEC_FILES = ['served.spec.ts', 'data-api-anonymous.spec.ts', 'production.spec.ts']

/** Environment variables that hold a credential stronger than the publishable key. Named, never printed. */
export const SECRET_NAMES = [
  'SUPABASE_SERVICE_ROLE_KEY',
  'SUPABASE_SECRET_KEY',
  'SUPABASE_DB_URL',
  'SUPABASE_DB_PASSWORD',
  'SUPABASE_ACCESS_TOKEN',
  'SUPABASE_JWT_SECRET',
]

/** The role claim of a JWT-shaped value, or null when it is not one. */
function jwtRole(value) {
  const parts = value.split('.')
  if (parts.length !== 3 || !parts[0].startsWith('eyJ')) return null
  try {
    const role = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')).role
    return typeof role === 'string' ? role : null
  } catch {
    return null
  }
}

/** True for a value that is a secret: a Supabase secret key or personal access token, a JWT whose role is not anon, or a URL with credentials in it (a database or proxy URL). */
export function looksSecret(value) {
  const v = String(value ?? '').trim()
  if (!v) return false
  if (/^sb_secret_/.test(v) || /^sbp_[0-9a-f]{20,}/i.test(v)) return true
  const role = jwtRole(v)
  if (role !== null && role !== 'anon') return true
  // Any URL with credentials before the host (user:password@, token@ or :password@): a database URL,
  // or a proxy URL with its credentials.
  return /^[a-z][a-z0-9+.-]*:\/\/[^/@\s]+@/i.test(v)
}

/** SEC-11.2: the names (never the values) of environment variables that hold a secret. Empty when the environment is clean. */
export function secretsInEnv(env) {
  const found = new Set()
  for (const [name, value] of Object.entries(env)) {
    if (value === undefined || value === '') continue
    if (SECRET_NAMES.includes(name.toUpperCase()) || looksSecret(value)) found.add(name)
  }
  return [...found].sort()
}

/**
 * The names of settings that would let a certificate the public web does not trust stand in for
 * production. The runner reads the Supabase URL and key from production's bundle, so it refuses to
 * start with any of them: an interceptor could otherwise point the run at another project.
 */
export function tlsOverrides(env) {
  const found = []
  if (env.NODE_EXTRA_CA_CERTS) found.push('NODE_EXTRA_CA_CERTS')
  if (env.NODE_TLS_REJECT_UNAUTHORIZED === '0') found.push('NODE_TLS_REJECT_UNAUTHORIZED')
  // Node flags that swap its built-in certificate list for the system's or OpenSSL's store, or load
  // another OpenSSL configuration (NODE_USE_SYSTEM_CA and OPENSSL_CONF do the same from the
  // environment); SSL_CERT_FILE and SSL_CERT_DIR feed that store.
  if (/(^|[\s"'])--(use-system-ca|use-openssl-ca|openssl-config|openssl-shared-config)\b/.test(env.NODE_OPTIONS ?? '')) found.push('NODE_OPTIONS')
  for (const name of ['NODE_USE_SYSTEM_CA', 'OPENSSL_CONF', 'SSL_CERT_FILE', 'SSL_CERT_DIR']) if (env[name]) found.push(name)
  return found
}

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]'])

/** The production app's origin: an https URL that is not a local address. Throws otherwise. */
export function productionAppOrigin(value) {
  let u
  try {
    u = new URL(String(value ?? ''))
  } catch {
    throw new Error('PRODUCTION_URL is not a valid URL. It should look like https://<app>.vercel.app.')
  }
  if (u.protocol !== 'https:') throw new Error('PRODUCTION_URL must be an https URL.')
  if (LOCAL_HOSTS.has(u.hostname)) throw new Error('PRODUCTION_URL names a local address; the production run is for production only.')
  return u.origin
}

// Anchored and without nested quantifiers (no backtracking blow-up on a large bundle).
const SUPABASE_URL_RE = /https:\/\/[a-z0-9]{20}\.supabase\.co(?![\w.-])/g
const PUBLISHABLE_RE = /sb_publishable_[A-Za-z0-9_-]{10,100}/g
const MAX_BYTES = 5_000_000

/** The scripts index.html loads or preloads, as same-origin paths under /assets/. */
export function scriptPaths(html) {
  const paths = new Set()
  for (const m of html.matchAll(/<(?:script|link)\b[^>]*?\b(?:src|href)="(\/assets\/[\w.-]+\.js)"/g)) paths.add(m[1])
  return [...paths]
}

/** SEC-11.1: the one Supabase URL and the one publishable key in the given scripts. Throws unless each is found exactly once. */
export function publicConfigFrom(sources) {
  const urls = new Set()
  const keys = new Set()
  for (const s of sources) {
    for (const m of s.matchAll(SUPABASE_URL_RE)) urls.add(m[0])
    for (const m of s.matchAll(PUBLISHABLE_RE)) keys.add(m[0])
  }
  if (urls.size !== 1) throw new Error(`Expected one Supabase project URL in the production bundle, found ${urls.size}.`)
  if (keys.size !== 1) throw new Error(`Expected one publishable key in the production bundle, found ${keys.size}.`)
  return { supabaseUrl: [...urls][0], publishableKey: [...keys][0] }
}

/** Reads a same-origin text response, refusing a redirect to another origin and stopping past MAX_BYTES (counted in bytes, as they arrive). */
async function readText(fetchFn, url) {
  const res = await fetchFn(url, { method: 'GET', redirect: 'follow' })
  if (!res.ok) throw new Error(`GET ${url} answered ${res.status}.`)
  if (res.url && new URL(res.url).origin !== new URL(url).origin) throw new Error(`GET ${url} was redirected to another origin (${new URL(res.url).origin}).`)
  if (Number(res.headers?.get?.('content-length') ?? 0) > MAX_BYTES) throw new Error(`GET ${url} is larger than ${MAX_BYTES} bytes.`)
  if (!res.body?.getReader) return res.text()
  const reader = res.body.getReader()
  const chunks = []
  let total = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    total += value.byteLength
    if (total > MAX_BYTES) {
      await reader.cancel()
      throw new Error(`GET ${url} returned more than ${MAX_BYTES} bytes.`)
    }
    chunks.push(value)
  }
  return Buffer.concat(chunks).toString('utf8')
}

/** Reads production's index.html and the scripts it loads, and returns the Supabase URL and publishable key in them. GET requests only, with no credential. */
export async function readPublicConfig(appOrigin, fetchFn = fetch) {
  const html = await readText(fetchFn, `${appOrigin}/`)
  const paths = scriptPaths(html)
  if (paths.length === 0) throw new Error('Production index.html loads no script under /assets/.')
  const sources = []
  for (const p of paths) sources.push(await readText(fetchFn, `${appOrigin}${p}`))
  return publicConfigFrom(sources)
}

/**
 * The environment the Playwright process gets: what it needs to run (paths, temp folders, proxy
 * settings, the browser) and the three public values. Nothing else from the caller's environment is
 * passed on; in particular not NODE_EXTRA_CA_CERTS, so only publicly trusted certificates pass
 * (SEC-11.4). The home folder is still the caller's, so on a developer's machine test code could read
 * files there: the boundary is the environment, and reviewers keep @prod-safe tests to the helpers.
 */
export function childEnv(parent, target) {
  const KEEP = ['PATH', 'Path', 'PATHEXT', 'HOME', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'SystemRoot', 'SYSTEMROOT', 'windir', 'ComSpec', 'TEMP', 'TMP', 'TMPDIR', 'LANG', 'TERM', 'CI', 'PLAYWRIGHT_BROWSERS_PATH', 'PW_CHROMIUM_EXECUTABLE', 'HTTPS_PROXY', 'HTTP_PROXY', 'NO_PROXY', 'https_proxy', 'http_proxy', 'no_proxy']
  const env = {}
  for (const name of KEEP) if (parent[name] !== undefined) env[name] = parent[name]
  return {
    ...env,
    SECURITY_TARGET: 'production',
    SECURITY_APP_URL: target.appOrigin,
    SUPABASE_URL: target.supabaseUrl,
    SUPABASE_PUBLISHABLE_KEY: target.publishableKey,
  }
}
