// Serves dist-security/ (the suite's own build, so `npm run build`'s dist/ is left alone) with the response headers from vercel.json, for the security tests.
// Vercel applies those headers; `vite preview` does not. The one change: the Supabase host in
// connect-src becomes the local stack's URL, and the server logs that it did so.
//
// Plain Node, no dependency. Binds to 127.0.0.1 only. Serves regular files under dist-security/ and
// nothing else (no directory listings, no SPA fallback, GET and HEAD only), like the static
// hosting it stands in for.
import { createServer } from 'node:http'
import { readFileSync, realpathSync, statSync, createReadStream } from 'node:fs'
import { extname, join, normalize, resolve, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = fileURLToPath(new URL('..', import.meta.url))

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
}

/** The headers vercel.json sends on every path, as a plain object. */
export function vercelHeaders(config) {
  const rule = config.headers.find((h) => h.source === '/(.*)')
  if (!rule) throw new Error('vercel.json has no headers rule for /(.*)')
  return Object.fromEntries(rule.headers.map((h) => [h.key, h.value]))
}

/** Replaces the https://<project>.supabase.co entry in connect-src with the local stack's origin. */
export function substituteSupabaseHost(csp, localOrigin) {
  let replaced = 0
  const out = csp
    .split(';')
    .map((part) => {
      const tokens = part.trim().split(/\s+/)
      if (tokens[0] !== 'connect-src') return tokens.join(' ')
      return tokens
        .map((t) => {
          if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(t)) return t
          replaced++
          return localOrigin
        })
        .join(' ')
    })
    .join('; ')
  if (replaced !== 1) throw new Error(`expected one Supabase host in connect-src, found ${replaced}`)
  return out
}

/** Maps a request path to a regular file inside root, or null. Refuses traversal and symlinks out of root. */
export function resolveFile(root, urlPath) {
  let decoded
  try {
    decoded = decodeURIComponent(urlPath)
  } catch {
    return null
  }
  if (decoded.includes('\0') || decoded.includes('\\')) return null
  const target = decoded.endsWith('/') ? decoded + 'index.html' : decoded
  const full = resolve(root, '.' + normalize('/' + target))
  const rootReal = realpathSync(root)
  if (!full.startsWith(rootReal + sep) && full !== rootReal) return null
  try {
    const real = realpathSync(full)
    if (!real.startsWith(rootReal + sep)) return null
    return statSync(real).isFile() ? real : null
  } catch {
    return null
  }
}

export function createDistServer({ distDir, headers }) {
  return createServer((req, res) => {
    const send = (status, body, extra = {}) => {
      res.writeHead(status, { ...headers, ...extra })
      res.end(req.method === 'HEAD' ? undefined : body)
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      return send(405, 'Method Not Allowed', { Allow: 'GET, HEAD', 'Content-Type': 'text/plain; charset=utf-8' })
    }
    const path = (req.url ?? '/').split('?')[0].split('#')[0]
    const file = resolveFile(distDir, path)
    if (!file) return send(404, 'Not Found', { 'Content-Type': 'text/plain; charset=utf-8' })
    res.writeHead(200, { ...headers, 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream' })
    if (req.method === 'HEAD') return res.end()
    const stream = createReadStream(file)
    stream.on('error', () => res.destroy())
    stream.pipe(res)
  })
}

function main() {
  const supabaseUrl = process.env.SUPABASE_URL
  if (!supabaseUrl) throw new Error('SUPABASE_URL is not set (the local stack URL)')
  const origin = new URL(supabaseUrl).origin
  const config = JSON.parse(readFileSync(join(ROOT, 'vercel.json'), 'utf8'))
  const headers = vercelHeaders(config)
  const original = headers['Content-Security-Policy']
  headers['Content-Security-Policy'] = substituteSupabaseHost(original, origin)
  console.log(`serve-dist: connect-src Supabase host replaced with ${origin} (the only change to vercel.json's policy)`)
  const port = Number(process.env.PORT ?? 4173)
  const server = createDistServer({ distDir: join(ROOT, 'dist-security'), headers })
  server.listen(port, '127.0.0.1', () => console.log(`serve-dist: http://127.0.0.1:${port}`))
  for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => server.close(() => process.exit(0)))
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main()
