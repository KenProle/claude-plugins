import { defineConfig, devices } from '@playwright/test'
import { BROWSER_TIMEZONE } from './e2e/security/support/stack.ts'
import { productionFromEnv } from './e2e/security/support/production.ts'
import { PRODUCTION_SPEC_FILES } from './scripts/production-target.mjs'

// The weekly read-only run against production (SEC-11). Start it with
// `npm run test:security:production` (scripts/security-tests-production.mjs), which reads the Supabase
// URL and publishable key from production's bundle and starts Playwright with no other credential.
// Unlike playwright.config.ts there is no global setup or teardown (nothing is written anywhere), no
// local server, and only @prod-safe tests in the files that hold them are loaded.

// SEC-11.2: refuses to load in a process that holds a secret, or without the runner's values.
const target = productionFromEnv()

export default defineConfig({
  projects: [
    {
      name: 'production',
      testDir: './e2e/security',
      // Only files whose module code touches no local file or local-stack key; each test in them still
      // needs the tag, and the coverage check refuses beforeAll/afterAll hooks in them (they run outside the guard).
      testMatch: PRODUCTION_SPEC_FILES,
      grep: /@prod-safe/,
      use: {
        ...devices['Desktop Chrome'],
        timezoneId: BROWSER_TIMEZONE,
        baseURL: target.appUrl,
        launchOptions: { executablePath: process.env.PW_CHROMIUM_EXECUTABLE || undefined },
      },
    },
  ],
  // One retry: a single network blip against production should not open an issue. A test that passes
  // only on retry is reported as flaky in the summary.
  retries: 1,
  workers: 1,
  fullyParallel: false,
  forbidOnly: true,
  outputDir: 'test-results-production',
  reporter: [['list'], ['json', { outputFile: 'playwright-report-production/results.json' }], ['html', { outputFolder: 'playwright-report-production/html', open: 'never' }]],
})
