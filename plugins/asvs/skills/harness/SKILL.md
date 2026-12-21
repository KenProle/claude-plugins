---
name: harness
description: Generate or extend a project's deterministic ASVS security test suite (Playwright) from its ASVS matrix - tests tagged @asvs-<id>, the coverage check that fails CI when an automated row has no test, the @prod-safe guard, and a weekly read-only production run. Ships a complete template for Vite + Supabase + Vercel apps; other stacks are built by analogy. Use after /asvs:scope, or when asked to add ASVS tests, a security test suite, or the production security run.
argument-hint: "[all | suite | production] "
---

# Build the ASVS security suite

The user invoked this with: `$ARGUMENTS` (empty means `all`: the suite, then the production run).

The suite is generated once and then runs with no LLM in it: plain Playwright tests on every pull request, and the read-only ones against production every week. This skill only writes and updates it.

**Paths.** `<plugin>` is the plugin's folder, two levels above this skill's folder (`${CLAUDE_PLUGIN_ROOT}` where set). Templates are under `<plugin>/templates/`.

## 0. Preconditions

- `docs/security/asvs.md` and `docs/security/asvs-5.0.0-ids.json` exist (run `/asvs:scope` first). The rows marked `automated` or `automated-local` are what this suite must prove.
- Read the project's dependency policy (`.claude/rules/dependencies.md` or CLAUDE.md) before adding anything. The suite needs `@playwright/test` (and its Chromium) and the `supabase` CLI as pinned devDependencies in the lock file: the scripts and CI call them through `npx --no`, which refuses to download a package that isn't installed. Never take their versions from a template or from memory: check each live (`npm view <package> version time maintainers license`, `npm ls --all` after install, `npm audit`, the GitHub Advisory Database, OSV.dev), give a release under a couple of weeks old the extra scrutiny the policy asks for, and write the justification where the policy says (a change's `design.md`, or the PR). The `supabase` package runs an install script that downloads its binary: say so in the justification, and check the policy allows it. The templates' unit tests use Vitest; with another runner, port them (they are small).
- Behaviour, a dependency and CI change together, so a project that uses OpenSpec gets a change for this (`/opsx:propose`), with `<plugin>/templates/openspec/security-verification-spec.md` as its delta spec. Its design records the decisions below; the ADRs come from `<plugin>/templates/docs/adr/`.
- If `/sec-context:guide` is available, load it for subprocesses, file paths, credentials and tokens before editing the runner scripts, the guard or the fixture.

## 1. Pick the template

`<plugin>/templates/vite-supabase-vercel/` is a complete, working harness, extracted from a production app (a Vite single-page app on Vercel, talking straight to Supabase: Auth with an OAuth provider and PKCE, PostgREST, RPCs, row-level security). It mirrors a repository's layout. Files and what to do with each:

| Part | Files | Fill in |
|---|---|---|
| Coverage check | `scripts/asvs-coverage.mjs` (+ `.test.mjs`) | `TARGET_LEVEL`, and `STATUSES` if the matrix differs. Generic |
| Guard and fixtures | `e2e/security/support/guard.ts`, `test.ts`, `guard.test.ts`, `guard.spec.ts` | Nothing: generic for any app whose only public credential is one publishable key |
| Local run | `scripts/security-tests.mjs`, `playwright.config.ts`, `e2e/security/support/stack.ts`, `global-setup.ts`, `global-teardown.ts`, `setup.spec.ts` | The browser time zone. Reads the local Supabase stack's URL and keys from `supabase status`, builds the app into `dist-security/` |
| Hosting | `scripts/serve-dist.mjs` (+ `.d.mts`), `e2e/security/served.spec.ts` | The expected header values from `vercel.json`. Serves the build with `vercel.json`'s headers, swapping only the Supabase host in `connect-src` |
| Data API | `support/data-api.ts`, `public-api.ts`, `exposed-objects.ts`, `covered-objects.ts`, `fixture.ts`, `exposed-objects.test.ts`, `data-api-anonymous.spec.ts`, `data-api-strangers.spec.ts`, `data-api-roles.spec.ts` | The fixture (tenants, users per role), the covered tables and functions, and each spec's attempts |
| Browser | `browser.spec.ts`, `bundle.spec.ts` | Screens, hostile-text fields, stored keys, sign-in and sign-out buttons, the identity provider |
| Production run | `scripts/security-tests-production.mjs`, `production-target.mjs` (+ `.d.mts`, `.test.mjs`), `production-check-summary.mjs`, `playwright.production.config.ts`, `e2e/security/support/production.ts`, `production.spec.ts`, `.github/workflows/production-security.yml` | The production URL, the action pins. Reads the backend URL and publishable key from production's own bundle; refuses to run with a secret in its environment |
| Glue | `tsconfig.e2e.json`, `snippets/ci-security-job.yml`, `snippets/package-scripts.json`, `snippets/gitignore.txt` | Merge into the project's files |

Every place that needs this project's values is marked `TODO(asvs)`, and the docs templates use `{{PLACEHOLDERS}}`; the worked example's values (a household budget app: The Parkers and The Lees, Ann, Ben, Cal, Dee, Eve, Fay) are left in so the code type-checks and shows the shape. **The coverage check fails while any marker or placeholder is left** in `e2e/security/`, `scripts/`, `docs/security/`, `.github/workflows/`, a `playwright*.config.ts` or the security-verification spec (in `openspec/specs/` or an open change), so nothing half-filled can pass.

**Another stack.** Keep the parts that do not depend on it: the matrix, the ids file, the coverage check, the `@asvs-<id>` and `@prod-safe` tag scheme, the guard, the rule that setup refuses anything but a local target, and the production runner's shape (only the public URL, public values read from the live app, a clean child environment). Replace the rest by analogy: a server-rendered app's sessions are cookies (V3.3 rows become real), its authorisation is tested through its own HTTP routes instead of PostgREST, its local stand-in for the host is its own dev server with production settings. Read the matching template file before writing each replacement, and say in the design which parts were adapted and why.

## 2. Copy and fill

1. Copy the template tree into the repository (skip files that exist; merge those by hand and show the user each conflict). Add the package scripts, the `.gitignore` lines, the `tsconfig.e2e.json` include, and Vitest's `include` for `scripts/**/*.test.mjs` and `e2e/**/*.test.ts` if they aren't covered.
2. Fill each `TODO(asvs)`, from the code and the matrix, deleting the marker as you go:
   - **The fixture** is the heart of it. Two tenants, every role, a signed-in user with no tenant, and a separate user only the sign-out tests use, all made up (`@example.com`), with fixed ids. Mirror the project's database-test fixture if it has one. It runs only against the local stack (keep `assertLocalStack` and the clean-up before and after).
   - **The Data API specs** prove what the matrix says: anonymous reads nothing (SEC-4.1, SEC-4.5); an outsider reads and changes nothing of another tenant, through every table and function (SEC-4.2, SEC-4.3); every exposed object is covered (SEC-4.4); a member cannot do admin operations and protected columns cannot be set (SEC-5). Each refusal has a control: the same read works for an insider, so an empty answer is the rule, not a typo.
   - **The browser specs**: no CSP violation on any screen, hostile text renders as text on every screen that shows user text, sign-out leaves nothing in storage and the old refresh token is refused, sign-in uses PKCE, no token in any URL.
   - **The tags**: each test carries one `@asvs-<id>` per matrix row it proves, plus `@prod-safe` when it only reads with no credential beyond the publishable key. Test names start with their scenario id.
3. Drop parts the project does not have (no OAuth: SEC-8; no Data API: SEC-4 and SEC-5 become tests of its own API), and change the matrix rows they would have proved.
4. In CI, add the job from `snippets/ci-security-job.yml` (start only the stack services the suite needs), or, when another CI job already starts the local stack, its steps to that job, so the stack starts once per run (Actions minutes). Merge only into a job that runs on every pull request (a documentation-only skip decided inside the job is fine, from a short list of documentation paths; never security docs, tests, hosting, schema, workflows or package files; see dev-workflow `new-project` step 8), has `permissions: contents: read`, `persist-credentials: false` and no secrets in its environment, and no `continue-on-error`; keep the stack services both need (Auth, PostgREST and Kong for this suite), give the job the sum of the timeouts, run each suite with `if: ${{ !cancelled() && steps.<stack step>.outcome == 'success' }}` so one failure doesn't hide the next, keep `test:asvs-coverage` unconditional, and require that job's name instead of a separate security job. Check every action pin live and pin the latest release by SHA with a version comment; never keep a SHA from a template unchecked. Add the job to the default branch's required checks (and say if the plan doesn't enforce rulesets).

## 3. The production run (`production`)

Part of the default setup (`all`): every project with a production address gets it unless the user says no. Say what it does before adding it, since it points tests at production:

- **Public repositories.** A public repository's run logs and issues are public, and a failure names the tests and ASVS ids that failed: a weakness published the day it appears. The workflow's first job checks the repository's visibility and skips the checks, with a warning, unless it is private (internal repositories count as public here). Making a repository public later publishes the issues and run logs it already has, so say that in the ADR. So for a public repository, say this before installing it and recommend running the production checks from a private repository instead (one that holds only the harness, pointed at the same URL), or leaving them out; install it there only if the user still wants it, knowing it does nothing while the repository is public.
- Fill `.github/workflows/production-security.yml` (URL, pins; the schedule at an odd minute) and `production-target.mjs`'s `PRODUCTION_SPEC_FILES` (only files whose module code touches no local file or local-stack key). The job uses no environment and no secret: the boundary is that the process holds only public values, not the guard.
- Write the ADR from `templates/docs/adr/check-production-weekly.md`.
- Rows that only production proves (3.4.1 HSTS, 12.2.2 certificates, 13.4.3 listings, 13.4.4 TRACE) move to `automated` with `SEC-11.x` proofs; `automated-local` rows the weekly run also covers can become `automated`.
- Run it once by hand (`workflow_dispatch`) after merge and show the user the result.

## 4. Prove it

Run, and fix until each passes; re-run only what failed:

- the unit tests (`npm test`, or the project's runner) for the guard, the coverage check, the exposed-object comparison and the production target;
- the suite against the local stack (`npx --no -- supabase start` first; the runner refuses a non-local URL). In a cloud container, start `dockerd` first, and if Playwright's browser download is blocked set `PW_CHROMIUM_EXECUTABLE` to a preinstalled Chromium;
- `npm run test:asvs-coverage`: no untested `automated` row, no stray tag, no skip, no template marker.

A test that fails because the app really falls short is a finding, not a test to loosen: tell the user, and with their agreement make the row a `gap` with an issue and remove the test (never `skip` it).

## 5. Finish

One PR (or the OpenSpec change's PR): the suite, the scripts, CI, the matrix rows it changed, the ADRs, and the dependency justification. Run `/dev-workflow:review-pr` on it (every reviewer: it adds scripts that spawn processes and handle keys). Tell the user what is proved now, what stays `manual` or `gap`, and how long the CI job takes.
