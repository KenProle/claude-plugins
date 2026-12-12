<!-- Template for /dev-workflow:new-project. Keep only the sections that apply, filled in
     from the real setup. Agent rules go in CLAUDE.md and .claude/rules/; this file is procedure and settings. -->

# Maintaining {{PROJECT_NAME}}

Procedures and settings that matter only some of the time. Rules every session needs are in `CLAUDE.md`; rules for certain files are in `.claude/rules/`.

## Releasing

{{How a merge to the default branch reaches users: what deploys automatically, where, and how to check it went live.}}

## Database migrations (if the project has a database)

- Merging a migration to `{{DEFAULT_BRANCH}}` applies it to production through `{{MIGRATE_WORKFLOW}}` (job `{{MIGRATE_JOB}}`), using the `production` environment's secret `{{DB_SECRET}}`. The environment allows only `{{DEFAULT_BRANCH}}`.
- After a migration merges, check that run is green; re-run it from the Actions tab if it failed.
- {{Whether the app deploys after the migration run or at the same time.}} Migrations are additive, and when the app can go live first, code that needs new schema merges only after its migration is in production (see `.claude/rules/database.md`).

### Owner-only commands

These touch production. Only the repository owner runs them, never an agent.

| Task | Command |
|---|---|
| Apply migrations by hand (fallback) | {{e.g. `npx supabase db push --remote`}} |
| Check nothing is left to apply | {{e.g. `npx supabase db push --remote --dry-run`}} |

## Repository settings

- Merge: squash only, head branches deleted on merge.
- Ruleset on `{{DEFAULT_BRANCH}}`: pull request required, CI jobs {{REQUIRED_CHECKS}} required. Renaming a job means updating the ruleset. The owner has an admin bypass for emergencies only.
- Environments: {{e.g. `production`, limited to the default branch, holding the deploy and database secrets}}.
- (with OpenSpec) The OpenSpec CLI is pinned to {{OPENSPEC_VERSION}} in `.claude/rules/openspec.md` and CI. To upgrade: install the new version, bump both pins, then run `openspec update` to regenerate the skills.
- Dependabot keeps GitHub Action pins current (`.github/dependabot.yml`).
- The daily vulnerability check is a scheduled workflow; GitHub disables schedules after 60 days without repository activity. Re-enable it in the Actions tab if that happens.

## Incidents

When something breaks in production, check the live system first (the deployed version, the production database) and say what was verified and what is a guess. Afterwards, write a postmortem in [`postmortems/`](postmortems/) from [the template](postmortems/TEMPLATE.md) and turn its action items into issues.
