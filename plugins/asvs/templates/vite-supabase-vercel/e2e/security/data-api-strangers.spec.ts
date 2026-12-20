// Group 2a: the Data API as strangers (SEC-4): someone with only the publishable key, a member of
// another household (Dee) and a signed-in user with no household (Eve). Local stack only.
import { BUDGET, CAT, CARD, INVITATION, LEES, PARKERS, PURCHASE } from './support/fixture.ts'
import { createHmac } from 'node:crypto'
import { anonymous, asServiceRole, asUser, Caller, graphqlDisabled, loadUsers, refused, rows, rpcRefused } from './support/data-api.ts'
import { COVERED_OBJECTS, RPC_ARGUMENTS, compareExposed, coveredNames, readExposedObjects, readRpcArguments } from './support/exposed-objects.ts'
import { stackFromEnv } from './support/stack.ts'
import { expect, test } from './support/test.ts'

const stack = stackFromEnv()

/** Reads at the Parkers' data, one list per table, by household and by the ids of known rows. */
// TODO(asvs): reads at one tenant's rows, one list per table, by tenant and by the id of a known row.
const PARKER_ROWS: { table: string; query: string }[] = [
  { table: 'households', query: `id=eq.${PARKERS}` },
  { table: 'purchases', query: `household_id=eq.${PARKERS}` },
  { table: 'purchases', query: `id=eq.${PURCHASE.bistro}` },
  { table: 'categories', query: `household_id=eq.${PARKERS}` },
  { table: 'categories', query: `id=eq.${CAT.diningOut}` },
  { table: 'budget_amounts', query: `household_id=eq.${PARKERS}` },
  { table: 'budget_amounts', query: `id=eq.${BUDGET.diningOut}` },
  { table: 'cards', query: `household_id=eq.${PARKERS}` },
  { table: 'cards', query: `id=eq.${CARD.blueVisa}` },
  { table: 'members', query: `household_id=eq.${PARKERS}` },
  { table: 'invitations', query: `household_id=eq.${PARKERS}` },
  { table: 'invitations', query: `id=eq.${INVITATION.parkerGuest}` },
]

/**
 * GraphQL: pg_graphql is not enabled on the local stack, so there is no data to read through it. This
 * asserts that, so the test fails if the extension appears and real GraphQL tests must be written
 * (SEC-4.4 fails then too). Whether production has it is threat model G-7.
 */
async function expectGraphqlDisabled(who: Caller, label: string) {
  const r = await who.graphql(`{ householdsCollection { edges { node { id } } } }`)
  expect(graphqlDisabled(r), `${label}: GraphQL must answer "pg_graphql extension is not enabled" locally, got ${r.status} ${JSON.stringify(r.body).slice(0, 160)}`).toBe(true)
}

test.describe('SEC-4 the Data API gives strangers nothing', () => {
  test('SEC-4.1 Anonymous caller reads nothing', { tag: ['@asvs-7.2.1', '@asvs-7.2.2', '@asvs-8.2.1', '@asvs-8.2.2', '@asvs-8.3.1', '@asvs-8.4.1', '@asvs-9.1.1', '@asvs-9.1.2'] }, async () => {
    const who = anonymous(stack)
    // Every exposed table, view and function as the stack reports it now, plus the covered list, so a
    // new function granted to anon is called here even before SEC-4.4 makes someone list it.
    const exposed = await readExposedObjects(stack)
    const live = (prefix: string) => exposed.filter((n) => n.startsWith(prefix)).map((n) => n.slice(prefix.length))
    const tables = [...new Set([...COVERED_OBJECTS.tables, ...live('rest:')])]
    const functions = [...new Set([...COVERED_OBJECTS.functions, ...live('rpc:')])]
    for (const table of tables) {
      const r = await who.get(table)
      expect(refused(r) || (r.status === 200 && Array.isArray(r.body) && r.body.length === 0), `anonymous select on ${table}: ${r.status}`).toBe(true)
    }
    // Arguments from the OpenAPI document, so each call matches the function's signature and reaches its permission check.
    const argumentsOf = await readRpcArguments(stack)
    for (const fn of functions) {
      expect(argumentsOf[fn], `${fn} is in the OpenAPI document`).toBeDefined()
      const r = await who.rpc(fn, argumentsOf[fn])
      // TODO(asvs): the functions anon may run, if any, each with a check that it returns only what it should; delete this branch if anon may run none.
      if (fn === 'applied_migrations') {
        // The one function anon may run in the example. It returns migration versions and nothing else.
        expect(r.status).toBe(200)
        expect(Array.isArray(r.body) && r.body.length > 0 && r.body.every((v) => typeof v === 'string' && /^\d{14}$/.test(v))).toBe(true)
      } else {
        expect(rpcRefused(r), `anonymous call of ${fn} with ${JSON.stringify(argumentsOf[fn])}: ${r.status} ${JSON.stringify(r.body).slice(0, 120)}`).toBe(true)
      }
    }
    await expectGraphqlDisabled(who, 'anonymous')

    // Tokens the backend must refuse (9.1.1, 9.1.2, 7.2.1): unsigned, signed with the wrong key, and a
    // real token with its payload changed. Each claims the service_role or another user's identity.
    const b64 = (v: unknown) => Buffer.from(typeof v === 'string' ? v : JSON.stringify(v)).toString('base64url')
    const exp = Math.floor(Date.now() / 1000) + 600
    const payload = { iss: 'forged', role: 'service_role', aud: 'authenticated', exp }
    const real = loadUsers().ann.accessToken.split('.')
    const alteredPayload = { ...JSON.parse(Buffer.from(real[1], 'base64url').toString('utf8')), sub: loadUsers().dee.id }
    const forged = {
      'alg none': `${b64({ alg: 'none', typ: 'JWT' })}.${b64(payload)}.`,
      'wrong key': `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64(payload)}.${createHmac('sha256', 'not-the-projects-secret-0123456789').update(`${b64({ alg: 'HS256', typ: 'JWT' })}.${b64(payload)}`).digest('base64url')}`,
      'changed payload': `${real[0]}.${b64(alteredPayload)}.${real[2]}`,
    }
    for (const [what, token] of Object.entries(forged)) {
      const r = await new Caller(stack, token).get('households')
      expect(r.status, `${what}: ${JSON.stringify(r.body).slice(0, 100)}`).toBe(401)
    }
  })

  for (const [name, who] of [
    ['Dee, admin of The Lees', 'dee'],
    ['Eve, with no household', 'eve'],
  ] as const) {
    test(`SEC-4.2 Outsider reads nothing of another household (${name})`, { tag: ['@asvs-8.2.2', '@asvs-8.3.1', '@asvs-8.4.1'] }, async () => {
      const caller = asUser(who, stack)
      // The same reads work for a Parker, so an empty answer is the access rules and not a typo.
      const ann = asUser('ann', stack)
      for (const { table, query } of PARKER_ROWS) {
        expect(rows(await ann.get(table, `select=*&${query}`)).length, `Ann reads ${table}?${query}`).toBeGreaterThan(0)
        expect(rows(await caller.get(table, `select=*&${query}`)), `${who} reads ${table}?${query}`).toEqual([])
      }
      await expectGraphqlDisabled(caller, who)
    })
  }

  test('SEC-4.3 Outsider changes nothing in another household', { tag: ['@asvs-8.2.2', '@asvs-8.3.1', '@asvs-8.4.1'] }, async () => {
    const admin = asServiceRole(stack)
    // TODO(asvs): snapshot the rows the outsiders below try to change.
    const before = {
      budget: rows(await admin.get('budget_amounts', `select=amount_cents&id=eq.${BUDGET.diningOut}`)),
      purchases: rows(await admin.get('purchases', `select=id,amount_cents&household_id=eq.${PARKERS}&order=id`)),
      categories: rows(await admin.get('categories', `select=id,name&household_id=eq.${PARKERS}&order=id`)),
    }
    for (const who of ['dee', 'eve'] as const) {
      const c = asUser(who, stack)
      // TODO(asvs): an insert, an update, a delete and a rename aimed at the other tenant's rows.
      // Insert a $42.50 purchase into The Parkers' Dining Out.
      const insert = await c.insert('purchases', { household_id: PARKERS, amount_cents: 4250, purchased_on: '2026-12-10', category_id: CAT.diningOut, store: 'Test Diner' })
      expect(refused(insert), `${who} insert: ${insert.status}`).toBe(true)
      // Change The Parkers' budget and delete a Parker purchase: no row is visible, so none is touched.
      const update = await c.update('budget_amounts', `id=eq.${BUDGET.diningOut}`, { amount_cents: 1 })
      expect(refused(update) || (update.status === 200 && (update.body as unknown[]).length === 0), `${who} update: ${update.status}`).toBe(true)
      const del = await c.remove('purchases', `id=eq.${PURCHASE.bistro}`)
      expect(refused(del) || (del.status === 200 && (del.body as unknown[]).length === 0), `${who} delete: ${del.status}`).toBe(true)
      const rename = await c.update('households', `id=eq.${PARKERS}`, { name: 'Taken Over' })
      expect(refused(rename) || (rename.status === 200 && (rename.body as unknown[]).length === 0), `${who} rename: ${rename.status}`).toBe(true)

      // Every household function, called with The Parkers' ids.
      // TODO(asvs): every function, called with the other tenant's ids.
      const calls: [string, unknown][] = [
        ['accept_invitation', { p_invitation_id: INVITATION.parkerGuest }],
        ['decline_invitation', { p_invitation_id: INVITATION.parkerGuest }],
        ['delete_category', { p_category_id: CAT.hobbies }],
        ['remove_scheduled_budget', { p_category_id: CAT.diningOut, p_month: '2026-01-01' }],
        ['create_household', { p_name: 'The Takeovers' }],
      ]
      for (const [fn, args] of calls) {
        const r = await c.rpc(fn, args)
        // A 404 / PGRST202 means PostgREST found no function with these argument names, so nothing
        // ran and nothing was checked: that must fail, not pass.
        const code = (r.body as { code?: string } | null)?.code
        expect(r.status >= 400 && r.status !== 404 && code !== 'PGRST202', `${who} ${fn}: ${r.status} ${JSON.stringify(r.body).slice(0, 120)}`).toBe(true)
      }
      const mine = await c.rpc('my_invitations', {})
      expect(rows(mine).some((i) => i.household_id === PARKERS)).toBe(false)
    }

    // TODO(asvs): prove nothing of the other tenant changed, and nothing was created in its name.
    // Nothing of The Parkers' changed, and nothing was created in their name.
    expect(rows(await admin.get('budget_amounts', `select=amount_cents&id=eq.${BUDGET.diningOut}`))).toEqual(before.budget)
    expect(rows(await admin.get('purchases', `select=id,amount_cents&household_id=eq.${PARKERS}&order=id`))).toEqual(before.purchases)
    expect(rows(await admin.get('categories', `select=id,name&household_id=eq.${PARKERS}&order=id`))).toEqual(before.categories)
    expect(rows(await admin.get('households', `select=name&id=eq.${PARKERS}`))).toEqual([{ name: 'The Parkers' }])
    expect(rows(await admin.get('invitations', `select=status&id=eq.${INVITATION.parkerGuest}`))).toEqual([{ status: 'pending' }])
    // No household named as in the attack exists, and the two seeded households are still there.
    expect(rows(await admin.get('households', `select=id&name=eq.${encodeURIComponent('The Takeovers')}`))).toEqual([])
    expect(rows(await admin.get('households', `select=id&name=eq.${encodeURIComponent('Taken Over')}`))).toEqual([])
    expect(rows(await admin.get('households', `select=id&id=eq.${LEES}`))).toHaveLength(1)
  })

  test('SEC-4.4 New table or function needs a test', async () => {
    const exposed = await readExposedObjects(stack)
    const { missing, stale } = compareExposed(exposed, coveredNames())
    expect(missing, 'exposed by the Data API but not covered by the suite (add it to COVERED_OBJECTS and test it)').toEqual([])
    expect(stale, 'listed as covered but no longer exposed').toEqual([])
    // SEC-4.5 calls each function by GET with the placeholder arguments in covered-objects.ts: their names must match the signatures.
    const argumentsOf = await readRpcArguments(stack)
    for (const fn of COVERED_OBJECTS.functions) {
      expect(Object.keys(RPC_ARGUMENTS[fn] ?? {}).sort(), `RPC_ARGUMENTS.${fn} names the function's parameters`).toEqual(Object.keys(argumentsOf[fn] ?? {}).sort())
    }
  })
})
