// `npm run test:security:production`: the weekly read-only run of the security suite against
// production (SEC-11). Run by .github/workflows/production-security.yml; runs the same way
// on Windows, macOS and Linux.
// 1. refuses to start if its environment holds any Supabase secret (SEC-11.2);
// 2. reads the Supabase URL and publishable key from production's own JavaScript (GET only);
// 3. runs playwright.production.config.ts, which selects only @prod-safe tests, in a child process
//    whose environment holds the app URL, the Supabase URL and the publishable key and nothing more
//    of this process's environment than paths and the browser (scripts/production-target.mjs).
// Every command and argument is fixed text, except the extra Playwright arguments, which are checked
// and passed as separate arguments, never joined into a string.
import { spawnSync } from 'node:child_process'
import { childEnv, productionAppOrigin, readPublicConfig, secretsInEnv, tlsOverrides } from './production-target.mjs'

// `npx` is npx.cmd on Windows, which Node can only start through a shell. Only constant arguments
// and the checked pass-through arguments reach it.
const shell = process.platform === 'win32'

const extra = process.argv.slice(2)
for (const a of extra) {
  if (!/^[\w@./=:-]+$/.test(a)) {
    console.error(`Unsupported argument: ${JSON.stringify(a)}`)
    process.exit(2)
  }
}

const secrets = secretsInEnv(process.env)
if (secrets.length) {
  console.error(`Refusing to run against production: the environment holds a secret in ${secrets.join(', ')}. The production run gets only the app's address (SEC-11.2).`)
  process.exit(1)
}

const tls = tlsOverrides(process.env)
if (tls.length) {
  console.error(`Refusing to run against production: ${tls.join(', ')} changes which certificates are trusted, and the run takes its Supabase URL and key from production's bundle. Unset it and run again.`)
  process.exit(1)
}

let appOrigin
try {
  appOrigin = productionAppOrigin(process.env.PRODUCTION_URL)
} catch (err) {
  console.error(err instanceof Error ? err.message : String(err))
  process.exit(1)
}

let config
try {
  config = await readPublicConfig(appOrigin)
} catch (err) {
  console.error(`Could not read the Supabase URL and publishable key from ${appOrigin}: ${err instanceof Error ? err.message : String(err)}`)
  process.exit(1)
}
console.log(`Production run: app ${appOrigin}, Supabase ${config.supabaseUrl}, publishable key read from the bundle.`)

const env = childEnv(process.env, { appOrigin, ...config })
const r = spawnSync('npx', ['--no', '--', 'playwright', 'test', '--config', 'playwright.production.config.ts', ...extra], { stdio: 'inherit', env, shell })
process.exit(r.status ?? 1)
