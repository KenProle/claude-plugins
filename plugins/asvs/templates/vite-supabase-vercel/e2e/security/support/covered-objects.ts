// The tables, views and functions the security tests cover (SEC-4.4), with no imports, so the
// production run's @prod-safe tests can use the list without loading the local-stack helpers.

/** Every table, view and function the suite's tests cover. A new one in an exposed schema fails SEC-4.4 until it is added here and tested. */
// TODO(asvs): every table, view and function this project exposes through the Data API (SEC-4.4 lists them from the local stack, so run the suite once and copy what it reports missing).
export const COVERED_OBJECTS = {
  tables: ['budget_amounts', 'cards', 'categories', 'households', 'invitations', 'members', 'purchases'],
  functions: ['accept_invitation', 'applied_migrations', 'create_household', 'decline_invitation', 'delete_category', 'my_invitations', 'remove_scheduled_budget'],
  // pg_graphql is not installed on the local stack, so GraphQL exposes no type to cover. If it is
  // enabled, introspection lists types and SEC-4.4 fails until they are listed here and tested.
  graphql: [] as string[],
}

/**
 * Placeholder arguments for each covered function, so a call matches its signature and reaches the
 * permission check rather than PostgREST's "no such function" (SEC-4.5 calls them by GET). SEC-4.4
 * checks the argument names against PostgREST's OpenAPI document on the local stack.
 */
// TODO(asvs): placeholder arguments for each function, named as in its signature.
export const RPC_ARGUMENTS: Record<string, Record<string, string>> = {
  accept_invitation: { p_invitation_id: '00000000-0000-0000-0000-000000000000' },
  applied_migrations: {},
  create_household: { p_name: 'x' },
  decline_invitation: { p_invitation_id: '00000000-0000-0000-0000-000000000000' },
  delete_category: { p_category_id: '00000000-0000-0000-0000-000000000000' },
  my_invitations: {},
  remove_scheduled_budget: { p_category_id: '00000000-0000-0000-0000-000000000000', p_month: '2026-01-01' },
}
