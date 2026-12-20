// The suite's `test`: Playwright's, plus the @prod-safe guard (SEC-10.3 to SEC-10.5). While a
// test tagged @prod-safe runs, every route it can send a request by
// is wrapped so a request that is not a read, or that carries more than the publishable key, is
// blocked before it is sent and fails the test. In the production run (SEC-11) every test is guarded,
// and a test without the tag refuses to start. See support/guard.ts.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { request as playwrightRequest, test as base, expect } from '@playwright/test'
import { contextOptionProblems, installGuards, Recorder, type GuardTargets } from './guard.ts'
import { isProductionRun, productionFromEnv } from './production.ts'

const DIST = join(import.meta.dirname, '..', '..', '..', 'dist-security')

export const test = base.extend<{
  recorder: Recorder
  /** Reads a built file from dist-security/. A @prod-safe test cannot use it: it throws. */
  distFile: (relativePath: string) => Buffer
  guard: void
}>({
  recorder: async ({ baseURL: _baseURL }, provide, testInfo) => {
    const prodSafe = testInfo.tags.includes('@prod-safe')
    if (isProductionRun()) {
      // SEC-11.1: only @prod-safe tests run against production, each in a process with no secret.
      if (!prodSafe) throw new Error(`"${testInfo.title}" is not tagged @prod-safe, so it may not run against production (SEC-11.1).`)
      productionFromEnv()
    }
    await provide(new Recorder(prodSafe, process.env.SUPABASE_PUBLISHABLE_KEY))
  },

  distFile: async ({ recorder }, provide) => {
    await provide((relativePath) => {
      recorder.require({ kind: 'file', path: `dist-security/${relativePath}` })
      return readFileSync(join(DIST, relativePath))
    })
  },

  guard: [
    async ({ recorder, browser, extraHTTPHeaders, httpCredentials, storageState, clientCertificates, ignoreHTTPSErrors, contextOptions }, provide) => {
      let restore = () => {}
      if (recorder.enabled) {
        // SEC-10.4: options from the config or test.use() reach contexts after any wrapper, so they are checked here.
        recorder.refuse([
          ...contextOptionProblems({ extraHTTPHeaders, httpCredentials, storageState, clientCertificates, ignoreHTTPSErrors }, 'the test options'),
          ...contextOptionProblems(contextOptions as Record<string, unknown>, 'contextOptions'),
        ])
        restore = await installGuards(recorder, { browser, apiRequest: playwrightRequest } as unknown as GuardTargets)
      }
      try {
        await provide()
      } finally {
        restore()
      }
      // A blocked request may have been caught by the test, so the problems are checked again here.
      if (recorder.problems.length) throw new Error(`@prod-safe test breaks the read-only rule (SEC-10.3): ${recorder.problems.join('; ')}`)
    },
    { auto: true },
  ],
})

// SEC-10.5: worker-level hooks run outside the per-test guard. In the production run they refuse to
// register, on this `test` and on Playwright's own, so an alias or a helper module cannot slip one in.
if (isProductionRun()) {
  for (const target of [test, base] as unknown as Record<string, unknown>[]) {
    for (const hook of ['beforeAll', 'afterAll']) {
      target[hook] = () => {
        throw new Error(`test.${hook}() runs outside the @prod-safe guard, so the production run refuses it (SEC-10.5).`)
      }
    }
  }
}

export { expect }
