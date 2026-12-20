// Group 3: the browser (SEC-6, SEC-7, SEC-8). Real Chromium against the built app served with the
// production headers, signed in as the made-up users on the local stack.
import { appOrigin, BROWSER_TIMEZONE, stackFromEnv } from './support/stack.ts'
import { signIn, statePath, storageStateFor } from './support/fixture.ts'
import { asUser, loadUsers, rows } from './support/data-api.ts'
import { PARKERS } from './support/fixture.ts'
import { expect, test } from './support/test.ts'
import type { Page } from '@playwright/test'

const stack = stackFromEnv()
const origin = appOrigin()

/** Records Content-Security-Policy violations the browser reports, before any page script runs. */
async function watchCsp(page: Page): Promise<() => Promise<string[]>> {
  const console: string[] = []
  page.on('console', (m) => {
    if (/Content Security Policy|Refused to (load|execute|connect|apply)/i.test(m.text())) console.push(m.text())
  })
  await page.addInitScript(() => {
    ;(window as unknown as { __csp: string[] }).__csp = []
    document.addEventListener('securitypolicyviolation', (e) => {
      ;(window as unknown as { __csp: string[] }).__csp.push(`${e.violatedDirective} blocked ${e.blockedURI}`)
    })
  })
  return async () => [...console, ...(await page.evaluate(() => (window as unknown as { __csp?: string[] }).__csp ?? []))]
}

// Each screen and text only that screen shows once its data has loaded.
// TODO(asvs): every screen (route) and text it shows only once its data has loaded.
const SCREENS: { route: string; shows: RegExp }[] = [
  { route: '/', shows: /Dining Out/ },
  { route: '/add', shows: /Add purchase/ },
  { route: '/purchases', shows: /Corner Bistro/ },
  { route: '/settings', shows: /Admin of The Parkers/ },
  { route: '/settings/categories', shows: /Kids' Clothes/ },
  { route: '/settings/cards', shows: /Blue Visa/ },
  { route: '/settings/members', shows: /Cal Parker/ },
]

// TODO(asvs): how to open a screen and know it has loaded, with this app's routing and markup.
async function openScreen(page: Page, route: string) {
  await page.goto(`/#${route}`)
  await expect(page.locator('main.content')).toBeVisible()
  // Wait until the screen has loaded something other than its loading text.
  await expect(page.locator('main.content .loading')).toHaveCount(0)
}

test.describe('SEC-6 the browser runs only the app\'s own code', () => {
  test.describe('signed in as Ann', () => {
    test.use({ storageState: statePath('ann') })

    test('SEC-6.1 No CSP violation on any screen', { tag: ['@asvs-1.3.2', '@asvs-3.4.3'] }, async ({ page }) => {
      const violations = await watchCsp(page)
      for (const { route, shows } of SCREENS) {
        await openScreen(page, route)
        await expect(page.locator('main.content')).toContainText(shows)
      }
      expect(await violations()).toEqual([])
    })

    test('SEC-6.2 Hostile text renders as text', { tag: ['@asvs-1.1.2', '@asvs-1.2.1', '@asvs-3.2.2'] }, async ({ page }) => {
      const ann = asUser('ann', stack)
      // TODO(asvs): put the hostile strings in every field a user types that another screen shows, and open each screen that shows them.
      const store = '<img src=x onerror=alert(1)>'
      const note = '<script>alert(1)</script>'
      const category = '"><svg onload=alert(1)>'
      // Dated today in the browser's time zone (playwright.config.ts sets it), so it is in the month the list opens on whatever the host's zone is.
      const today = new Date().toLocaleDateString('en-CA', { timeZone: BROWSER_TIMEZONE })
      const made = await ann.insert('categories', { household_id: PARKERS, name: category })
      expect(made.status, JSON.stringify(made.body)).toBe(201)
      const categoryId = (made.body as { id: string }[])[0].id
      const bought = await ann.insert('purchases', { household_id: PARKERS, amount_cents: 1999, purchased_on: today, category_id: categoryId, store, note })
      expect(bought.status, JSON.stringify(bought.body)).toBe(201)
      const purchaseId = (bought.body as { id: string }[])[0].id

      try {
        const dialogs: string[] = []
        page.on('dialog', (d) => {
          dialogs.push(d.message())
          void d.dismiss()
        })
        const violations = await watchCsp(page)

        const hostileElements = () =>
          page.evaluate(() => document.querySelectorAll('img[onerror], svg[onload], img[src="x"], main script, [onerror], [onload]').length)

        await openScreen(page, '/')
        await expect(page.getByText(category, { exact: true }).first()).toBeVisible()
        expect(await hostileElements()).toBe(0)

        await openScreen(page, '/purchases')
        await expect(page.getByText(store, { exact: true })).toBeVisible()
        expect(await hostileElements()).toBe(0)

        // The note is shown when the purchase is opened for editing (a text field, not markup).
        await openScreen(page, `/edit/${purchaseId}`)
        await expect(page.getByLabel(/note/i)).toHaveValue(note)
        expect(await hostileElements()).toBe(0)

        await openScreen(page, '/settings/categories')
        await expect(page.getByText(category, { exact: true }).first()).toBeVisible()
        expect(await hostileElements()).toBe(0)

        expect(dialogs).toEqual([])
        expect(await violations()).toEqual([])
      } finally {
        await ann.remove('purchases', `id=eq.${purchaseId}`)
        await ann.rpc('delete_category', { p_category_id: categoryId })
        expect(rows(await ann.get('categories', `select=id&household_id=eq.${PARKERS}&id=eq.${categoryId}`))).toEqual([])
      }
    })
  })
})

test.describe('SEC-7 signing out ends the session on the device', () => {
  /** Fay signs in at the start of the test (her own session, so no other test's is ended) and opens the app. */
  // TODO(asvs): the sign-out user, and this app's sign-out and sign-in button names.
  async function openAsFay(browser: import('@playwright/test').Browser) {
    const fay = loadUsers().fay
    const session = await signIn(stack, fay.email, fay.password)
    const context = await browser.newContext({ storageState: storageStateFor(stack, origin, session) })
    const page = await context.newPage()
    await page.goto('/#/settings')
    await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible()
    return { context, page, session }
  }

  const storedKeys = (page: Page) => page.evaluate(() => Object.keys(localStorage).concat(Object.keys(sessionStorage)))

  test('SEC-7.1 Nothing remains in the browser', { tag: ['@asvs-14.3.1'] }, async ({ browser }) => {
    const { context, page } = await openAsFay(browser)
    try {
      // Control: while signed in, the session and the remembered membership are stored.
      // TODO(asvs): every key the app stores for a signed-in user (here the session and the remembered membership).
      const before = await storedKeys(page)
      expect(before.some((k) => /^sb-.*-auth-token$/.test(k))).toBe(true)
      await expect.poll(() => storedKeys(page)).toContain('example.membership')

      await page.getByRole('button', { name: 'Sign out' }).click()
      await expect(page.getByRole('button', { name: 'Sign in with Google' })).toBeVisible()

      const after = await storedKeys(page)
      expect(after.filter((k) => k.startsWith('sb-') || k === 'example.membership')).toEqual([])
      await page.reload()
      await expect(page.getByRole('button', { name: 'Sign in with Google' })).toBeVisible()
      expect(await storedKeys(page)).not.toContain('example.membership')
    } finally {
      await context.close()
    }
  })

  test('SEC-7.2 Old refresh token is refused', async ({ browser }) => {
    const { context, page, session } = await openAsFay(browser)
    try {
      const refreshToken = session.refresh_token
      await page.getByRole('button', { name: 'Sign out' }).click()
      await expect(page.getByRole('button', { name: 'Sign in with Google' })).toBeVisible()

      const res = await fetch(`${stack.url}/auth/v1/token?grant_type=refresh_token`, {
        method: 'POST',
        headers: { apikey: stack.publishableKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh_token: refreshToken }),
      })
      expect(res.status).toBeGreaterThanOrEqual(400)
      expect(res.status).toBeLessThan(500)
      expect(JSON.stringify(await res.json())).not.toContain('access_token')

      // Supabase Auth also refuses the old access token. The Data API does not check the session, so a
      // copied access token still reads data until it expires (up to jwt_expiry, 1 hour): ASVS 7.4.1 is a gap.
      const user = await fetch(`${stack.url}/auth/v1/user`, { headers: { apikey: stack.publishableKey, Authorization: `Bearer ${session.access_token}` } })
      expect(user.status).toBe(403)
    } finally {
      await context.close()
    }
  })
})

test.describe('SEC-8 sign-in uses PKCE and keeps tokens out of URLs', () => {
  // TODO(asvs): the identity provider and the button that starts sign-in.
  test('SEC-8.1 Sign-in starts with PKCE', { tag: ['@asvs-10.1.2', '@asvs-10.2.1'] }, async ({ page }) => {
    let authorize: URL | undefined
    // Capture the request to Supabase Auth and stop it there: it is never followed to Google.
    await page.route('**/auth/v1/authorize**', (route) => {
      authorize = new URL(route.request().url())
      return route.abort()
    })
    await page.goto('/')
    await page.getByRole('button', { name: 'Sign in with Google' }).click()
    await expect.poll(() => authorize?.href).toBeTruthy()
    const q = authorize!.searchParams
    expect(authorize!.origin).toBe(new URL(stack.url).origin)
    expect(q.get('provider')).toBe('google')
    expect(q.get('code_challenge')).toMatch(/^[A-Za-z0-9_-]{43,}$/)
    // supabase-js sends the method in lower case; Supabase Auth reads it case-insensitively. Never `plain`.
    expect(q.get('code_challenge_method')).toMatch(/^s256$/i)
    for (const name of ['access_token', 'refresh_token', 'token', 'password']) expect(q.has(name), name).toBe(false)
  })

  test.describe('signed in as Ann', () => {
    test.use({ storageState: statePath('ann') })

    test('SEC-8.2 No token in any URL', { tag: ['@asvs-14.2.1'] }, async ({ page }) => {
      const urls: string[] = []
      page.on('request', (r) => urls.push(r.url()))
      page.on('framenavigated', (f) => urls.push(f.url()))
      for (const { route } of SCREENS) {
        await openScreen(page, route)
        urls.push(page.url())
      }
      const stored = JSON.parse(await page.evaluate(() => localStorage.getItem(Object.keys(localStorage).find((k) => /^sb-.*-auth-token$/.test(k))!)!)) as {
        access_token: string
        refresh_token: string
      }
      expect(urls.length).toBeGreaterThan(SCREENS.length)
      for (const u of urls) {
        expect(u, 'no token parameter').not.toMatch(/access_token=|refresh_token=|[?&#]token=/)
        expect(u.includes(stored.access_token), `access token in ${u.slice(0, 80)}`).toBe(false)
        expect(u.includes(stored.refresh_token), `refresh token in ${u.slice(0, 80)}`).toBe(false)
      }
    })
  })
})

