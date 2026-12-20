// TODO(asvs): this whole file is the worked example from the project the plugin was extracted from (two households, admins, a member, an outsider). Rewrite it for this project: mirror its pgTAP fixture if it has one, keep the fixed ids, the local-only check and the clean-up, and keep at least two tenants, each role, a signed-in user with no tenant and one user only the sign-out tests use.
// The made-up households the suite runs against, built on the LOCAL stack only (design D3).
// It mirrors supabase/tests/00_fixture.sql.inc: The Parkers (Ann and Ben admins, Cal member),
// The Lees (Dee admin), Eve with no household; plus Fay, a Parkers member used only by the
// sign-out tests. Same fixed ids for households, categories, cards and purchases.
//
// Order (the invite-only hook, HH-9, needs it): clean up what an earlier run left; insert the
// households and their data as service_role; insert a pending invitation per test email;
// create each user through the Auth admin API (the hook lets invited emails in); add the
// memberships; close the invitations.
import { randomBytes } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { assertLocalStack, type Stack } from './stack.ts'

// TODO(asvs): the fixed ids of this project's made-up tenants and their rows.
export const PARKERS = '10000000-0000-0000-0000-000000000001'
export const LEES = '10000000-0000-0000-0000-000000000002'

export const CAT = {
  clothes: '20000000-0000-0000-0000-000000000001',
  kidsClothes: '20000000-0000-0000-0000-000000000002',
  adultsClothes: '20000000-0000-0000-0000-000000000003',
  diningOut: '20000000-0000-0000-0000-000000000004',
  hobbies: '20000000-0000-0000-0000-000000000005',
  gifts: '20000000-0000-0000-0000-000000000006',
  family: '20000000-0000-0000-0000-000000000007',
  leeGroceries: '20000000-0000-0000-0000-000000000099',
}
export const CARD = { blueVisa: '30000000-0000-0000-0000-000000000001', leeAmex: '30000000-0000-0000-0000-000000000099' }
export const PURCHASE = {
  bistro: '40000000-0000-0000-0000-000000000001',
  shoes: '40000000-0000-0000-0000-000000000002',
  leeMarket: '40000000-0000-0000-0000-000000000099',
}
export const BUDGET = {
  diningOut: '50000000-0000-0000-0000-000000000004',
  kidsClothes: '50000000-0000-0000-0000-000000000002',
  leeGroceries: '50000000-0000-0000-0000-000000000099',
}
export const INVITATION = { parkerGuest: '60000000-0000-0000-0000-000000000001', leeGuest: '60000000-0000-0000-0000-000000000099' }

export type UserKey = 'ann' | 'ben' | 'cal' | 'fay' | 'dee' | 'eve'

// TODO(asvs): one made-up person per role and tenant, an outsider with no tenant, and a user for the sign-out tests.
const PEOPLE: { key: UserKey; name: string; email: string; household: string | null; role: 'admin' | 'member' | null }[] = [
  { key: 'ann', name: 'Ann Parker', email: 'ann.parker@example.com', household: PARKERS, role: 'admin' },
  { key: 'ben', name: 'Ben Parker', email: 'ben.parker@example.com', household: PARKERS, role: 'admin' },
  { key: 'cal', name: 'Cal Parker', email: 'cal.parker@example.com', household: PARKERS, role: 'member' },
  { key: 'fay', name: 'Fay Parker', email: 'fay.parker@example.com', household: PARKERS, role: 'member' },
  { key: 'dee', name: 'Dee Lee', email: 'dee.lee@example.com', household: LEES, role: 'admin' },
  { key: 'eve', name: 'Eve Stone', email: 'eve.stone@example.com', household: null, role: null },
]

export interface TestUser {
  id: string
  email: string
  password: string
  /** Access token from setup's sign-in; valid for an hour, longer than a run. */
  accessToken: string
  refreshToken: string
}
export type UserMap = Record<UserKey, TestUser>

export const AUTH_DIR = join(import.meta.dirname, '..', '.auth')
export const USERS_FILE = join(AUTH_DIR, 'users.json')
export const statePath = (key: UserKey) => join(AUTH_DIR, `${key}.state.json`)

type Fetch = typeof fetch

class Api {
  private stack: Stack
  private doFetch: Fetch
  private token: string
  constructor(stack: Stack, doFetch: Fetch, token: string = stack.serviceRoleKey) {
    this.stack = stack
    this.doFetch = doFetch
    this.token = token
  }
  private headers(extra: Record<string, string> = {}) {
    return {
      apikey: this.stack.publishableKey,
      Authorization: `Bearer ${this.token}`,
      'Content-Type': 'application/json',
      ...extra,
    }
  }
  async call(method: string, path: string, body?: unknown, extra: Record<string, string> = {}) {
    const res = await this.doFetch(`${this.stack.url}${path}`, {
      method,
      headers: this.headers(extra),
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const text = await res.text()
    if (!res.ok) throw new Error(`${method} ${path} -> ${res.status}: ${text.slice(0, 300)}`)
    return text ? JSON.parse(text) : null
  }
  insert(table: string, rows: unknown[]) {
    return this.call('POST', `/rest/v1/${table}`, rows, { Prefer: 'return=minimal' })
  }
}

/**
 * Builds the fixture on the local stack and writes the user map and one browser storage state per
 * user into e2e/security/.auth (gitignored: they hold the local stack's refresh tokens).
 * Throws before any request if `stack.url` is not the local stack (SEC-10.2).
 */
export async function setupFixture(stack: Stack, appOrigin: string, doFetch: Fetch = fetch): Promise<UserMap> {
  assertLocalStack(stack.url)
  const api = new Api(stack, doFetch)
  const emails = PEOPLE.map((p) => p.email)

  // 1. Clean up what an earlier run left.
  await cleanupFixture(stack, doFetch)

  // TODO(asvs): steps 2 to 5 create the tenants and the users in the order this project's sign-up rules need (here an invite-only hook).
  // 2. The households. Their rows come later, written by their own admins through the Data API:
  //    service_role has no USAGE on the private schema, which the table triggers need.
  await api.insert('households', [
    { id: PARKERS, name: 'The Parkers' },
    { id: LEES, name: 'The Lees' },
  ])
  // 3. A pending invitation per test email (the sign-up hook allows only invited addresses).
  await api.insert(
    'invitations',
    PEOPLE.map((p) => ({ household_id: p.household ?? LEES, email: p.email, role: p.role ?? 'member' })),
  )

  // 4. Users, through the Auth admin API, with a random password each.
  const users = {} as UserMap
  for (const p of PEOPLE) {
    const password = randomBytes(18).toString('base64url')
    const created = await api.call('POST', '/auth/v1/admin/users', {
      email: p.email,
      password,
      email_confirm: true,
      user_metadata: { full_name: p.name },
    })
    users[p.key] = { id: created.id, email: p.email, password, accessToken: '', refreshToken: '' }
  }

  // 5. Memberships, as the pgTAP fixture does, then close the invitations (Eve's is declined, the
  //    others accepted) and add one open invitation per household for the read tests.
  await api.insert(
    'members',
    PEOPLE.filter((p) => p.household).map((p) => ({ household_id: p.household, user_id: users[p.key].id, role: p.role, display_name: p.name })),
  )
  const eve = PEOPLE.find((p) => p.key === 'eve')!.email
  const others = emails.filter((e) => e !== eve)
  await api.call('PATCH', `/rest/v1/invitations?email=in.(${others.join(',')})&status=eq.pending`, { status: 'accepted' })
  await api.call('PATCH', `/rest/v1/invitations?email=eq.${eve}&status=eq.pending`, { status: 'declined' })
  await api.insert('invitations', [
    { id: INVITATION.parkerGuest, household_id: PARKERS, email: 'guest.parker@example.com', role: 'member' },
    { id: INVITATION.leeGuest, household_id: LEES, email: 'guest.lee@example.com', role: 'member' },
  ])

  // 6. Sessions: sign each user in once and save a browser storage state with the session where
  //    the app keeps it (ADR 0016). Tests never sign these sessions out or refresh them.
  mkdirSync(AUTH_DIR, { recursive: true })
  for (const p of PEOPLE) {
    const session = await signIn(stack, users[p.key].email, users[p.key].password, doFetch)
    users[p.key].accessToken = session.access_token
    users[p.key].refreshToken = session.refresh_token
    writeFileSync(statePath(p.key), JSON.stringify(storageStateFor(stack, appOrigin, session)), { mode: 0o600 })
  }

  // TODO(asvs): each tenant's rows, written by its own admin through the Data API so the row-level security and triggers run.
  // 7. Their data (rows made up, nothing from a real household), written by their own admins.
  const ann = new Api(stack, doFetch, users.ann.accessToken)
  const dee = new Api(stack, doFetch, users.dee.accessToken)
  const cat = (id: string, household: string, parent: string | null, name: string) => ({ id, household_id: household, parent_id: parent, name })
  const budget = (id: string, household: string, category: string, cents: number) => ({
    id,
    household_id: household,
    category_id: category,
    effective_month: '2026-01-01',
    amount_cents: cents,
  })
  await ann.insert('categories', [
    cat(CAT.clothes, PARKERS, null, 'Clothes'),
    cat(CAT.kidsClothes, PARKERS, CAT.clothes, "Kids' Clothes"),
    cat(CAT.adultsClothes, PARKERS, CAT.clothes, "Adults' Clothes"),
    cat(CAT.diningOut, PARKERS, null, 'Dining Out'),
    cat(CAT.hobbies, PARKERS, null, 'Hobbies'),
    cat(CAT.gifts, PARKERS, null, 'Gifts'),
    cat(CAT.family, PARKERS, null, 'Family'),
  ])
  await dee.insert('categories', [cat(CAT.leeGroceries, LEES, null, 'Groceries')])
  await ann.insert('cards', [{ id: CARD.blueVisa, household_id: PARKERS, nickname: 'Blue Visa' }])
  await dee.insert('cards', [{ id: CARD.leeAmex, household_id: LEES, nickname: 'Lee Amex' }])
  await ann.insert('budget_amounts', [
    budget(BUDGET.diningOut, PARKERS, CAT.diningOut, 30000),
    budget(BUDGET.kidsClothes, PARKERS, CAT.kidsClothes, 6000),
  ])
  await dee.insert('budget_amounts', [budget(BUDGET.leeGroceries, LEES, CAT.leeGroceries, 60000)])
  await ann.insert('purchases', [
    { id: PURCHASE.bistro, household_id: PARKERS, amount_cents: 3850, purchased_on: '2026-12-05', category_id: CAT.diningOut, store: 'Corner Bistro', card_id: CARD.blueVisa, note: 'Birthday lunch' },
    { id: PURCHASE.shoes, household_id: PARKERS, amount_cents: 4599, purchased_on: '2026-12-08', category_id: CAT.kidsClothes, store: 'Shoe Barn', card_id: null, note: null },
  ])
  await dee.insert('purchases', [
    { id: PURCHASE.leeMarket, household_id: LEES, amount_cents: 12475, purchased_on: '2026-12-06', category_id: CAT.leeGroceries, store: 'Green Market', card_id: null, note: null },
  ])
  writeFileSync(USERS_FILE, JSON.stringify(users), { mode: 0o600 })
  return users
}

/**
 * Removes the fixture: the households by fixed id (their rows go with them) and the test users.
 * Runs before setup and again after the run, so the developer's local database, and the pgTAP tests
 * that expect no households, are left as they were. Refuses anything but the local stack.
 */
export async function cleanupFixture(stack: Stack, doFetch: Fetch = fetch): Promise<void> {
  assertLocalStack(stack.url)
  const api = new Api(stack, doFetch)
  // TODO(asvs): delete the made-up tenants by their fixed ids (their rows should go with them).
  await api.call('DELETE', `/rest/v1/households?id=in.(${PARKERS},${LEES})`)
  const emails = PEOPLE.map((p) => p.email)
  const list = await api.call('GET', '/auth/v1/admin/users?per_page=1000')
  for (const u of list.users as { id: string; email: string }[]) {
    if (emails.includes(u.email)) await api.call('DELETE', `/auth/v1/admin/users/${u.id}`)
  }
}

/** Password sign-in on the local stack (the Email provider is on there only). Returns the session. */
export async function signIn(stack: Stack, email: string, password: string, doFetch: Fetch = fetch) {
  const res = await doFetch(`${stack.url}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: stack.publishableKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  })
  if (!res.ok) throw new Error(`sign-in failed for a test user: ${res.status}`)
  return (await res.json()) as { access_token: string; refresh_token: string; expires_in: number; expires_at: number; token_type: string; user: { id: string } }
}

export type Session = Awaited<ReturnType<typeof signIn>>

/** The key under which supabase-js (and so the app) keeps the session in localStorage. */
export const sessionKey = (stack: Stack) => `sb-${new URL(stack.url).hostname.split('.')[0]}-auth-token`

/** A Playwright storage state that holds this session where the app looks for it. */
export function storageStateFor(stack: Stack, appOrigin: string, session: Session) {
  return { cookies: [], origins: [{ origin: appOrigin, localStorage: [{ name: sessionKey(stack), value: JSON.stringify(session) }] }] }
}
