// Group 2b: roles and column grants at the Data API (SEC-5). Local stack only.
import { BUDGET, CAT, INVITATION, LEES, PARKERS, PURCHASE } from './support/fixture.ts'
import { asServiceRole, asUser, loadUsers, refused, rows, type Result } from './support/data-api.ts'
import { stackFromEnv } from './support/stack.ts'
import { expect, test } from './support/test.ts'

const stack = stackFromEnv()

/** A refused write: an error status, or a 200 that touched no row (row-level security hides the rows). */
function noEffect(r: Result): boolean {
  return refused(r) || (r.status === 200 && Array.isArray(r.body) && r.body.length === 0)
}

test.describe('SEC-5 roles and column grants hold at the Data API', () => {
  test('SEC-5.1 Member cannot do admin operations', { tag: ['@asvs-8.2.1', '@asvs-8.3.1'] }, async () => {
    const cal = asUser('cal', stack)
    const admin = asServiceRole(stack)
    const ben = loadUsers().ben

    // Control: the same operations are the admins' to do, so a refusal is about Cal's role. Ann
    // reads the same rows Cal tries to change.
    expect(rows(await asUser('ann', stack).get('invitations', `select=id&id=eq.${INVITATION.parkerGuest}`))).toHaveLength(1)

    // TODO(asvs): each admin-only operation, tried by a member, then (below) proof that nothing changed.
    const attempts: [string, Result][] = [
      ['rename the household', await cal.update('households', `id=eq.${PARKERS}`, { name: 'Cal Family' })],
      ['invite someone', await cal.insert('invitations', { household_id: PARKERS, email: 'new.guest@example.com', role: 'member' })],
      ['revoke an invitation', await cal.update('invitations', `id=eq.${INVITATION.parkerGuest}`, { status: 'revoked' })],
      ['change a budget', await cal.update('budget_amounts', `id=eq.${BUDGET.diningOut}`, { amount_cents: 99 })],
      ['add a category', await cal.insert('categories', { household_id: PARKERS, name: 'Cal Snacks' })],
      ['remove Ben', await cal.remove('members', `user_id=eq.${ben.id}`)],
      ['make himself an admin', await cal.update('members', `user_id=eq.${loadUsers().cal.id}`, { role: 'admin' })],
    ]
    for (const [what, r] of attempts) expect(noEffect(r), `Cal tries to ${what}: ${r.status} ${JSON.stringify(r.body).slice(0, 120)}`).toBe(true)

    expect(rows(await admin.get('households', `select=name&id=eq.${PARKERS}`))).toEqual([{ name: 'The Parkers' }])
    expect(rows(await admin.get('invitations', `select=email&household_id=eq.${PARKERS}&email=eq.new.guest@example.com`))).toEqual([])
    expect(rows(await admin.get('invitations', `select=status&id=eq.${INVITATION.parkerGuest}`))).toEqual([{ status: 'pending' }])
    expect(rows(await admin.get('budget_amounts', `select=amount_cents&id=eq.${BUDGET.diningOut}`))).toEqual([{ amount_cents: 30000 }])
    expect(rows(await admin.get('categories', `select=id&household_id=eq.${PARKERS}&name=eq.Cal Snacks`))).toEqual([])
    expect(rows(await admin.get('members', `select=role&user_id=eq.${ben.id}`))).toEqual([{ role: 'admin' }])
    expect(rows(await admin.get('members', `select=role&user_id=eq.${loadUsers().cal.id}`))).toEqual([{ role: 'member' }])
  })

  test('SEC-5.2 Protected columns cannot be set', { tag: ['@asvs-8.2.3', '@asvs-15.3.3'] }, async () => {
    const ann = asUser('ann', stack)
    const admin = asServiceRole(stack)
    const users = loadUsers()
    // TODO(asvs): columns the database must set itself (owner, tenant, flags), each tried by a client, and a control insert without them.
    const base = { amount_cents: 1234, purchased_on: '2026-12-11', category_id: CAT.diningOut, store: 'Mass Assignment Cafe' }

    const asBen = await ann.insert('purchases', { ...base, household_id: PARKERS, created_by: users.ben.id })
    expect(refused(asBen), `created_by: ${asBen.status}`).toBe(true)
    const intoLees = await ann.insert('purchases', { ...base, household_id: LEES })
    expect(refused(intoLees), `household_id of another household: ${intoLees.status}`).toBe(true)
    const buffer = await ann.insert('categories', { household_id: PARKERS, name: 'Sneaky Buffer', is_buffer: true })
    expect(refused(buffer), `is_buffer: ${buffer.status}`).toBe(true)
    const moveHousehold = await ann.update('purchases', `id=eq.${PURCHASE.bistro}`, { household_id: LEES })
    expect(noEffect(moveHousehold), `moving a purchase: ${moveHousehold.status}`).toBe(true)

    // Control: the same insert without the protected columns works, and the database fills them in.
    const ok = await ann.insert('purchases', { ...base, household_id: PARKERS })
    expect(ok.status).toBe(201)
    const stored = (ok.body as Record<string, unknown>[])[0]
    expect(stored.created_by).toBe(users.ann.id)
    expect(stored.household_id).toBe(PARKERS)
    expect(rows(await ann.remove('purchases', `id=eq.${stored.id}`))).toHaveLength(1)

    expect(rows(await admin.get('purchases', `select=id&store=eq.Mass Assignment Cafe`))).toEqual([])
    expect(rows(await admin.get('categories', `select=id&household_id=eq.${PARKERS}&name=eq.Sneaky Buffer`))).toEqual([])
    expect(rows(await admin.get('purchases', `select=household_id&id=eq.${PURCHASE.bistro}`))).toEqual([{ household_id: PARKERS }])
  })
})
