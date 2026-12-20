// Types for scripts/serve-dist.mjs, for the TypeScript tests that import it.
export function vercelHeaders(config: { headers: { source: string; headers: { key: string; value: string }[] }[] }): Record<string, string>
export function substituteSupabaseHost(csp: string, localOrigin: string): string
export function resolveFile(root: string, urlPath: string): string | null
