// The local Supabase stack the security suite talks to. `npm run test:security` reads the URL and
// keys from `supabase status` and puts them in these environment variables.
import { isProductionRun, productionFromEnv } from './production.ts'

export interface Stack {
  url: string
  publishableKey: string
  serviceRoleKey: string
}

const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost'])

/** SEC-10.2: anything that writes calls this first. Throws unless the URL is the local stack. */
export function assertLocalStack(url: string): void {
  let host: string
  try {
    host = new URL(url).hostname
  } catch {
    throw new Error('Refusing to run: the Supabase URL is not a valid URL, so it cannot be shown to be the local stack.')
  }
  if (!LOCAL_HOSTS.has(host)) {
    throw new Error(
      `Refusing to run: the Supabase URL's host is "${host}", not 127.0.0.1 or localhost. ` +
        'The security suite writes test users and rows, so it only runs against the local stack.',
    )
  }
}

export function stackFromEnv(env: NodeJS.ProcessEnv = process.env): Stack {
  const url = env.SUPABASE_URL
  const publishableKey = env.SUPABASE_PUBLISHABLE_KEY
  const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !publishableKey || !serviceRoleKey) {
    throw new Error(
      'SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY and SUPABASE_SERVICE_ROLE_KEY are not set. ' +
        'Run the suite with `npm run test:security`, which reads them from the local stack (`npx --no -- supabase start` first).',
    )
  }
  assertLocalStack(url)
  return { url: url.replace(/\/$/, ''), publishableKey, serviceRoleKey }
}

/** What a @prod-safe test may use: the Supabase URL and the publishable key, never a stronger key. */
export interface PublicStack {
  url: string
  publishableKey: string
}

/**
 * The Supabase project a @prod-safe test talks to: production in the production run (SEC-11), the
 * local stack otherwise. Never returns the service_role key.
 */
export function publicStackFromEnv(env: NodeJS.ProcessEnv = process.env): PublicStack {
  if (isProductionRun(env)) {
    const { url, publishableKey } = productionFromEnv(env)
    return { url, publishableKey }
  }
  const { url, publishableKey } = stackFromEnv(env)
  return { url, publishableKey }
}

/** The app's origin, as the Playwright config serves it. */
export function appOrigin(env: NodeJS.ProcessEnv = process.env): string {
  return `http://127.0.0.1:${Number(env.PORT ?? 4173)}`
}

/** The browser's time zone, fixed in playwright.config.ts so the app's idea of "today" does not depend on the host. Tests that date a row compute it in this zone. */
// TODO(asvs): the time zone the app's users are in.
export const BROWSER_TIMEZONE = 'America/New_York'
