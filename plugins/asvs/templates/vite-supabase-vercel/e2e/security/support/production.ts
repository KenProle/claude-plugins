// The production target, as the Playwright process sees it (SEC-11). Only
// `npm run test:security:production` (scripts/security-tests-production.mjs) sets it up: that runner
// reads the public values from production's bundle and starts Playwright with nothing else.
import { productionAppOrigin, secretsInEnv } from '../../../scripts/production-target.mjs'

/** What a visitor's browser has: the app, the Supabase URL and the publishable key. No key that can do more. */
export interface PublicTarget {
  appUrl: string
  url: string
  publishableKey: string
}

/** True when this process is the production run. */
export const isProductionRun = (env: NodeJS.ProcessEnv = process.env) => env.SECURITY_TARGET === 'production'

/** SEC-11.2: the production run's target, after checking the process holds no secret. Throws otherwise. */
export function productionFromEnv(env: NodeJS.ProcessEnv = process.env): PublicTarget {
  const secrets = secretsInEnv(env)
  if (secrets.length) throw new Error(`Refusing to run against production: the environment holds a secret in ${secrets.join(', ')} (SEC-11.2).`)
  const appUrl = productionAppOrigin(env.SECURITY_APP_URL)
  const url = env.SUPABASE_URL ?? ''
  const publishableKey = env.SUPABASE_PUBLISHABLE_KEY ?? ''
  if (!/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(url)) throw new Error('SUPABASE_URL is not a Supabase project URL. Run the production checks with `npm run test:security:production`.')
  if (!/^sb_publishable_[A-Za-z0-9_-]{10,100}$/.test(publishableKey)) throw new Error('SUPABASE_PUBLISHABLE_KEY is not a publishable key. Run the production checks with `npm run test:security:production`.')
  return { appUrl, url, publishableKey }
}
