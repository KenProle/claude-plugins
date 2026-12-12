---
paths:
  - "{{MIGRATIONS_DIR}}/**"
---
<!-- Template for /dev-workflow:new-project, copied to .claude/rules/database.md when the project
     has a database with migrations. Add paths for other database code (for example the schema or
     data-access folder). Add sections the code can't tell an agent, each verified against the
     code: access-control conventions, data conventions (for example money as integer cents),
     and anti-patterns with their fix. Delete this comment. -->

# Database

<!-- Synced from KenProle/claude-plugins dev-workflow {{PLUGIN_VERSION}} template on {{DATE}}. -->

## Migrations

These rules are for everyone, agents included. The owner's commands for production are in `docs/maintaining.md`; keep the two apart, so a rule for agents never reads as a ban on the owner, or an owner command as something an agent may run.

- Migrations live in `{{MIGRATIONS_DIR}}`. Create one with `{{NEW_MIGRATION_COMMAND}}`, apply them all to the local database from scratch with `{{RESET_COMMAND}}`, and test with `{{DB_TEST_COMMAND}}`.
- Never edit a migration that has reached production; add a new one.
- (if migrations auto-apply on merge) Merging to `{{DEFAULT_BRANCH}}` applies new migrations to production through `{{MIGRATE_WORKFLOW}}`. {{Either: "The app deploys only after that run succeeds." Or: "The app deploys at the same time and may go live before the migration finishes, or without it if the run fails."}}
- Every migration is additive, so the app version already live keeps working against the new schema (and a rollback stays safe): add tables and columns, never drop or rename them in the same change; remove them in a later PR once no deployed code uses them.
- (if the app can go live before its migration) New code must not depend on schema that isn't in production yet. Ship the migration in its own PR first, check the migration run is green, then merge the code that uses it; or make the code work when the new table or column is missing.
- Agents never run commands against the production database (`{{REMOTE_COMMAND_FLAGS}}`), including tests that would write to it.
- Enforced by: {{the migration workflow and the database tests in CI; say which rules have no check yet}}.
