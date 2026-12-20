// Group 4: nothing secret reaches the bundle (SEC-9). Reads the suite's build in dist-security/, so it is not @prod-safe.
import { readdirSync } from 'node:fs'
import { join, relative } from 'node:path'
import { stackFromEnv } from './support/stack.ts'
import { expect, test } from './support/test.ts'

const stack = stackFromEnv()
const DIST = join(import.meta.dirname, '..', '..', 'dist-security')

function filesUnder(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? filesUnder(join(dir, e.name)) : [join(dir, e.name)]))
}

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

test.describe('SEC-9 only the publishable key reaches the browser', () => {
  test('SEC-9.1 No secret in the bundle', async ({ distFile }) => {
    const files = filesUnder(DIST).map((f) => relative(DIST, f).split('\\').join('/'))
    expect(files.some((f) => f.endsWith('.js'))).toBe(true)
    let sawPublishableKey = false
    for (const file of files) {
      if (!/\.(js|css|html|webmanifest|json|svg|txt|map)$/.test(file)) continue
      const text = distFile(file).toString('utf8')
      expect(text, `${file} holds the service_role key`).not.toContain(stack.serviceRoleKey)
      expect(jwtRoles(text), `${file} holds a service_role JWT`).not.toContain('service_role')
      expect(text, `${file} holds a secret key`).not.toMatch(/sb_secret_[A-Za-z0-9_-]+/)
      expect(text, `${file} holds a private key block`).not.toMatch(/-----BEGIN [A-Z ]*PRIVATE KEY-----/)
      if (text.includes(stack.publishableKey)) sawPublishableKey = true
    }
    // The scan read the build under test: the one Supabase key in it is the publishable key.
    expect(sawPublishableKey).toBe(true)
  })
})
