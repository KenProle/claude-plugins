import { defineConfig, devices } from '@playwright/test'
import { BROWSER_TIMEZONE } from './e2e/security/support/stack.ts'

// The security suite (from the asvs plugin). Run it with `npm run test:security`, which starts from
// the local Supabase stack, builds the app against it and then runs Playwright. A functional
// end-to-end project can be added beside `security`.

const APP_PORT = Number(process.env.PORT ?? 4173)

// The production run has its own config (playwright.production.config.ts); this one writes test data.
if (process.env.SECURITY_TARGET === 'production') throw new Error('playwright.config.ts is for the local stack. Run the production checks with `npm run test:security:production`.')

export default defineConfig({
  projects: [
    {
      name: 'security',
      testDir: './e2e/security',
      testMatch: '**/*.spec.ts',
      // Checks only production can answer (no TLS locally); the production run's config runs it.
      testIgnore: '**/production.spec.ts',
      use: {
        ...devices['Desktop Chrome'],
        timezoneId: BROWSER_TIMEZONE,
        baseURL: `http://127.0.0.1:${APP_PORT}`,
        // For a machine that has a Chromium but cannot download Playwright's own build. Unset in CI.
        launchOptions: { executablePath: process.env.PW_CHROMIUM_EXECUTABLE || undefined },
      },
    },
  ],
  globalSetup: './e2e/security/support/global-setup.ts',
  globalTeardown: './e2e/security/support/global-teardown.ts',
  // No retries (a flaky test must show), and one worker so no two tests refresh the same token.
  retries: 0,
  workers: 1,
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : [['list']],
  webServer: {
    // serve-dist reads SUPABASE_URL from the environment `npm run test:security` sets.
    command: 'node scripts/serve-dist.mjs',
    url: `http://127.0.0.1:${APP_PORT}/`,
    reuseExistingServer: false,
    timeout: 30_000,
    stdout: 'pipe',
  },
})
