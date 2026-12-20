// `npm run test:security`: runs the security suite against the local Supabase stack.
// 1. reads the local stack's URL and keys from `supabase status` (start it first: `npx --no -- supabase start`);
// 2. builds the app against that stack into dist-security/ (not dist/), so the tests see the bundle a browser would get;
// 3. runs Playwright's `security` project, passing any extra arguments through.
// Same steps on Windows, macOS and Linux. Every command and argument below is fixed text;
// nothing from the environment or the arguments is put into a shell command line except the
// extra Playwright arguments, which are passed as separate arguments, never joined into a string.
import { spawnSync } from 'node:child_process'

// `npx` is npx.cmd on Windows, which Node can only start through a shell. Only constant
// arguments reach a shell: the pass-through arguments are checked first (see below).
const shell = process.platform === 'win32'

function run(args, env) {
  const r = spawnSync('npx', ['--no', '--', ...args], { stdio: 'inherit', env: { ...process.env, ...env }, shell })
  if (r.status !== 0) process.exit(r.status ?? 1)
}

function stackStatus() {
  const r = spawnSync('npx', ['--no', '--', 'supabase', 'status', '-o', 'json'], { encoding: 'utf8', shell })
  if (r.status !== 0) {
    console.error('Could not read the local Supabase stack. Start it with `npx --no -- supabase start` (Docker must be running).')
    process.exit(1)
  }
  const start = r.stdout.indexOf('{')
  const s = JSON.parse(r.stdout.slice(start, r.stdout.lastIndexOf('}') + 1))
  if (!s.API_URL || !s.PUBLISHABLE_KEY || !s.SERVICE_ROLE_KEY) {
    console.error('`supabase status` did not report API_URL, PUBLISHABLE_KEY and SERVICE_ROLE_KEY. Is the API (PostgREST, Kong, Auth) running?')
    process.exit(1)
  }
  return { url: s.API_URL, publishableKey: s.PUBLISHABLE_KEY, serviceRoleKey: s.SERVICE_ROLE_KEY }
}

// Extra arguments go to a shell on Windows, so accept only plain option and test-name text.
const extra = process.argv.slice(2)
for (const a of extra) {
  if (!/^[\w@./=:-]+$/.test(a)) {
    console.error(`Unsupported argument: ${JSON.stringify(a)}`)
    process.exit(2)
  }
}

const stack = stackStatus()
const { hostname } = new URL(stack.url)
if (hostname !== '127.0.0.1' && hostname !== 'localhost') {
  console.error(`Refusing to run: the Supabase URL's host is ${hostname}, not the local stack.`)
  process.exit(1)
}

run(['vite', 'build', '--outDir', 'dist-security', '--emptyOutDir'], { VITE_SUPABASE_URL: stack.url, VITE_SUPABASE_PUBLISHABLE_KEY: stack.publishableKey })
run(['playwright', 'test', '--project=security', ...extra], {
  SUPABASE_URL: stack.url,
  SUPABASE_PUBLISHABLE_KEY: stack.publishableKey,
  SUPABASE_SERVICE_ROLE_KEY: stack.serviceRoleKey,
})
