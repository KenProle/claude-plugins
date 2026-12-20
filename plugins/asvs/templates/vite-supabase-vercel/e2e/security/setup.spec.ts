import { expect, test } from '@playwright/test'
import { setupFixture } from './support/fixture.ts'
import { appOrigin, assertLocalStack } from './support/stack.ts'

test.describe('SEC-10 setup writes only to the local stack', () => {
  test('SEC-10.2 Setup refuses a remote database before any request', async () => {
    const requests: string[] = []
    const recordingFetch: typeof fetch = (input) => {
      requests.push(String(input))
      return Promise.reject(new Error('no request may be sent'))
    }
    const remote = { url: 'https://abcdefghij.supabase.co', publishableKey: 'sb_publishable_made_up', serviceRoleKey: 'made-up' }
    await expect(setupFixture(remote, appOrigin(), recordingFetch)).rejects.toThrow(/not 127\.0\.0\.1 or localhost/)
    expect(requests).toEqual([])
  })

  test('SEC-10.2 Only 127.0.0.1 and localhost count as local', async () => {
    expect(() => assertLocalStack('http://127.0.0.1:54321')).not.toThrow()
    expect(() => assertLocalStack('http://localhost:54321')).not.toThrow()
    expect(() => assertLocalStack('https://abcdefghijklmnopqrst.supabase.co')).toThrow()
    expect(() => assertLocalStack('http://127.0.0.1.evil.example')).toThrow()
    expect(() => assertLocalStack('not a url')).toThrow()
  })
})
