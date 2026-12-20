// Types for production-target.mjs, so the TypeScript security suite can import it.
export const PRODUCTION_SPEC_FILES: string[]
export const SECRET_NAMES: string[]
export function looksSecret(value: unknown): boolean
export function tlsOverrides(env: Record<string, string | undefined>): string[]
export function secretsInEnv(env: Record<string, string | undefined>): string[]
export function productionAppOrigin(value: unknown): string
export function scriptPaths(html: string): string[]
export function publicConfigFrom(sources: string[]): { supabaseUrl: string; publishableKey: string }
export function readPublicConfig(appOrigin: string, fetchFn?: typeof fetch): Promise<{ supabaseUrl: string; publishableKey: string }>
export function childEnv(
  parent: Record<string, string | undefined>,
  target: { appOrigin: string; supabaseUrl: string; publishableKey: string },
): Record<string, string>
