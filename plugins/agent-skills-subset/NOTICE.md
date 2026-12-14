# Notice

This plugin contains 14 skills copied from [addyosmani/agent-skills](https://github.com/addyosmani/agent-skills) (MIT licence, Copyright (c) 2025 Addy Osmani; full text in `LICENSE-agent-skills`) at commit `57d90c8b288b6d87787e6451f24af6e095ef4488` (plugin v0.6.19, 2026-12-02), adapted by Ken Prole's Claude Code sessions in December 2026. The choice of skills is in Tally ADR 0011 and its evaluation (`docs/adr/0011-adopt-selected-agent-skills.md` and `docs/evaluations/agent-skills.md` in KenProle/tally).

Not copied from upstream: the other 12 skills, `hooks/`, `scripts/` (including the `scripts/` folders inside `accessibility-engineering` and `constraint-driven-development`), `commands/`, `agents/`, `evals/`, `.github/`, the plugin manifests, and `doubt-driven-development/references/shared/orchestration-patterns.md` (it describes upstream's own commands and personas).

Every adapted `SKILL.md` has an "Adapted from" line under its frontmatter. Where `references/shared/` holds the same checklist in several skills, the copies are kept identical.

## What changed, by skill

The lists below were written by the sessions that made the edits, as a record of what to re-apply when updating from upstream.

## Group a summary

All five SKILL.md files: added the "Adapted from addyosmani/agent-skills at 57d90c8 (MIT)" line under the frontmatter.

## interview-me
- Replaced references to upstream skills not vendored (`idea-refine`, `spec-driven-development`, `planning-and-task-breakdown`) with the project's spec workflow (for example `/openspec-explore`, `/openspec-propose`) in the Overview, Step 6, Interaction with Other Skills and Verification. Merged the planning bullet into the propose bullet.

## incremental-implementation
- Narrowed the description: multi-file or multi-layer feature/behaviour changes and plan tasks; not single-file fixes, docs, config, copy or styling.
- Removed the pointer to `git-workflow-and-versioning` (not vendored).
- Feature flags (Rule 3): added that a flag in browser code is compiled into the public bundle (for example `VITE_` variables), so it only hides unfinished UI and never guards data, permissions or secrets.
- Rule 5: replaced "migrations should have rollback migrations" with fix forward (additive, compatible with the previous app version, a bad migration is corrected by a new one, no down migrations).
- Increment checklist: `npx tsc --noEmit` became "the repository's type-check command (`tsc --noEmit`, ...)" so it does not suggest an unpinned `npx` fetch.
- `references/shared/definition-of-done.md` left verbatim (shared copy, identical to shipping-and-launch's).

## source-driven-development
- Replaced the pointer to the `security-and-hardening` skill (not vendored) with a plain-text reference to prompt injection (OWASP Top 10 for LLM Applications, LLM01).
- The SKILL.md text never mentions the upstream `sdd-cache` hook, so there was nothing to remove; the hook is not shipped.

## doubt-driven-development
- Removed the "Cross-model escalation" section (the mandatory offer to send the artifact to Gemini or Codex CLIs, with its invocation steps and non-interactive rules). Replaced it with one line: keep the review inside the session's own agents and do not offer other vendors' models or CLIs. Removed the matching rationalization rows, red flags and verification items.
- Replaced the references to upstream `agents/` and the `code-reviewer` persona (not shipped) with plain text about subagents and reviewer personas.
- Replaced `/review` and `code-review-and-quality` (upstream command and skill, not shipped) with PR review (`/dev-workflow:review-pr`).
- Dropped the `references/shared/orchestration-patterns.md` reference file (it describes upstream's own commands and personas) and rewrote the two sentences that cited it.

## test-driven-development
- Narrowed the description: bug fixes (failing reproduction test first) and adding or changing logic with testable behaviour; not docs, config, copy, styling or mechanical renames and moves. Kept the "even when the code is pasted inline" clause.
- Added styling-only changes to When NOT to use.
- Replaced "Chrome DevTools MCP" with the session's existing browser tools, and "DevTools setup instructions" with a pointer to the vendored `browser-testing-with-devtools` skill's workflows (no MCP install).
- See Also and `references/shared/testing-patterns.md`: removed the Jest-only "Mock Functions" and "Mock Modules" snippets, the Supertest/Express "API / Integration Testing" section and the Playwright "E2E Testing" section (with their table-of-contents entries), and updated the tool list in both intros. Jest-style assertions, React Testing Library, mocking at boundaries and the anti-patterns stay.
# Group b changes

All four SKILL.md files: added the one-line "Adapted from addyosmani/agent-skills at 57d90c8 (MIT)" note under the frontmatter.

## debugging-and-error-recovery
- Narrowed the description: it now triggers only when something has actually failed (failing test, broken build, regression, runtime error), and it says not to use it for new features, refactors, docs, config or styling. Kept the clause that still applies when the cause looks obvious from a pasted trace, so reproduce-first holds.
- Safe Fallback Patterns: replaced the `getConfig` silent default (`console.warn` plus a default value) with `requireConfig`, which throws on missing config. Added a note that a Vite app reads `import.meta.env`, not `process.env`. Reason: a missing config value should fail loudly, as the evaluation asks. The graceful-degradation chart example is kept.
- Build Failure Triage: "run npm install" became "reinstall with the project's clean-install command (e.g. `npm ci`)". This follows the lockfile and dependency policy.
- Everything else is unchanged: reproduce-first, triage, untrusted error output, Rationalizations, Red Flags and Verification.

## browser-testing-with-devtools
- Description: no longer requires Chrome DevTools MCP. It now says to use the project's or session's existing browser tooling and that the skill installs nothing.
- Replaced "Setting Up Chrome DevTools MCP" (the `.mcp.json` snippet with `npx -y chrome-devtools-mcp@latest`, `--isolated` and `--autoConnect`) with a short "Browser Tooling" section. It says to use what exists (a `/run` or project skill, the session's browser tools, an already-configured DevTools server), to install nothing and add no MCP server, and to follow the dependency policy and ask the owner if a new tool is needed.
- Profile Isolation: removed the `--autoConnect` and `--browser-url` specifics. The risk is now stated generically (attaching to the everyday browser exposes all its windows). The first rule became "default to a dedicated or temporary profile". The other rules are unchanged.
- Small wording changes: "Chrome DevTools MCP provides" became "Browser tools typically provide", and one rationalization row now says "Browser tooling" instead of "DevTools MCP".
- Kept verbatim: the workflows, the untrusted-content rules, the read-only JavaScript constraints, Rationalizations, Red Flags and Verification.

## performance-optimization
- Step 5: removed the `npx bundlesize` and `npx ... lhci autorun` block. It now says to enforce budgets with existing tooling (the sizes the build already reports, before/after traces), and to follow the dependency policy and ask the owner if a new tool is needed.
- Step 1: "Chrome DevTools MCP → Performance trace" became "Browser tooling → Performance trace". The `web-vitals` example now notes that it is a new dependency and needs the policy and the owner's approval first.
- references/shared/performance-checklist.md: replaced the `npx lighthouse`, `webpack-bundle-analyzer`, `vite-bundle-visualizer` and `bundlesize` lines with one line: use DevTools Lighthouse and the build's reported sizes, and new tools need the policy and the owner's approval.
- Kept: measure first, revert neutral changes, the attempt ledger, `EXPLAIN ANALYZE` and index guidance. The pool and caching material is one bullet each and does not dominate, so it is kept.

## constraint-driven-development
- Cut down to the floor guard and the ratchet. Removed: the interview (Steps 1–2); the CONSTRAINTS.md template and the step that added lines to AGENTS.md/CLAUDE.md (Step 3); the scanner and install matrix (pip, pipx, brew, `npm i -D` for semgrep, gitleaks, osv-scanner, lighthouse, size-limit, axe, depcruise, stryker) and the package.json scripts with the `scripts/quality-gate.mjs` reference (Step 4); the /build, /test, /review, /ship lifecycle table (Step 5); most Sane Defaults; the Escalation Path.
- Added a "The Floor" section adapted from the template's floor. It adds `oxlint-disable` and pgTAP `skip(` / `todo_skip(`, and says thresholds live in CI, lint and test config "or any file where the bar is written down".
- Guard the Bar: kept. Its moves now point at the project's check config instead of CONSTRAINTS.md, add oxlint and pgTAP, treat a new TODO as a note and not a failure, and treat exceptions generically. It states that the floor guard adds no dependency and that adding it as a project script is the owner's call.
- Ratchet: kept. Values are recorded where the project already records its bar: ask the owner rather than create a new file, and use the PR description for one-offs. Kept three default rows (project coverage, exception lifetime, ratchet tolerance).
- Removed references to skills we don't ship (code-review-and-quality, security-and-hardening, ci-cd-and-automation) and `/build auto`. Description rewritten to match the narrower scope.
- Rationalizations kept whole. Red Flags and Verification trimmed to the items that still apply.
- references/floor-guard.md: added `oxlint-disable` to SUPPRESSIONS (`eslint-disable` was already there). Added pgTAP `skip(` / `todo_skip(`, checked only in .sql/.pg files. Moved `TODO` out of STUBS into a NOTES check that prints but never changes the exit code. Removed the Step 4, Step 6 and Escalation Path references. CONSTRAINTS.md handling is kept as optional. Tested in a scratch repo: pgTAP skips and oxlint-disable give exit 1, a TODO alone gives exit 0 with a note, and a JS `function skip()` is not flagged.
## Group c summary

All five SKILL.md files: added the "Adapted from addyosmani/agent-skills at 57d90c8 (MIT)" line under the frontmatter. Frontmatter names unchanged; descriptions under 1024 characters.

## accessibility-engineering
- Description: "running axe-core or pa11y" became "running an automated accessibility checker" (the tools are not installed with the skill).
- Phase 2: removed the `npx --yes` axe-core and pa11y commands and the `scripts/audit-a11y.sh` instructions (scripts are not shipped; installing tools needs the dependency policy). Replaced them with: use the project's own test tooling, then the manual keyboard and screen-reader pass; if an automated checker is wanted, ask the owner and follow the dependency policy.
- See Also: removed the link to `../../agents/accessibility-auditor.md` (not shipped).
- Red Flags and Verification touch-target lines: added "24 px is the WCAG AA minimum; prefer 44 px" (keeps the higher project bar).
- Verification: "Automated audit passes" became "Automated checks the project has (tests, lint) pass".
- `references/shared/accessibility-checklist.md`: replaced the two `npx --yes` lines under Testing Tools with a comment pointing to the project's own tooling and the dependency policy. Otherwise verbatim.

## frontend-ui-engineering
- Removed the Storybook line from the file-structure example.
- Removed Tailwind utility classes from the code examples and deleted the Tailwind responsive-grid block (kept "Design for mobile first" and the breakpoints).
- Removed the React Query optimistic-update example (kept the skeleton example).
- Verification: "dev tools or axe-core" became "dev tools or the project's own accessibility checks".
- "Avoid the AI Aesthetic" section and table kept whole (owner's request).
- `references/shared/accessibility-checklist.md`: same `npx` trim as above.

## shipping-and-launch
- Removed the Feature Flag Strategy section, canary and percentage rollout steps, the Rollout Decision Thresholds table and the Error Budget Release Gate (they assume traffic and flag tooling a small app doesn't have). Kept a two-step staged sequence (staging, then production with health check).
- When to Roll Back and the rollback-plan trigger conditions: removed 2x-baseline and P95 thresholds; use concrete symptoms instead.
- Rollback steps: removed the feature-flag option; `git revert <commit> && git push` became "revert through the normal PR process, or redeploy the previous build" (no pushes straight to main).
- Database considerations: "migration has a rollback" became "migration stays compatible with the previous app version; fix forward, no down migrations". Removed feature-flag and database-rollback times.
- Removed the Express server-side error handler (stack-specific); kept the React error boundary.
- Removed the flag and error-budget rationalization, red flags and verification items. Kept the pre-launch checklist, rollback-plan requirement, post-launch first-hour verification and the "configuration by memory, not code" red flag.
- See Also: the observability link now just points to that skill (its SLO material was trimmed).
- `references/shared/performance-checklist.md`: replaced the unpinned `npx lighthouse` and bundle-analyzer commands with "use the project's existing tooling; follow the dependency policy and ask the owner first".
- `references/shared/accessibility-checklist.md`: same `npx` trim as above.
- `references/shared/security-checklist.md`: removed the "Use alongside the `security-and-hardening` skill" sentence (skill not shipped).
- `references/shared/definition-of-done.md`: replaced references to the skills we don't ship (`planning-and-task-breakdown`, `code-review-and-quality`, `code-simplification`, `documentation-and-adrs`, `security-and-hardening`) with plain text.

## deprecation-and-migration
- Deprecation-notice example: replaced `npx migrate-check` (a made-up or unvetted tool) with "Run your tests to verify the switch".
- Schema rules: "Every migration has a tested down path" became "No down migrations: fix forward; keep every migration compatible with the previous app version so rollback means reverting the app".
- `CREATE INDEX CONCURRENTLY`: added that it cannot run inside a transaction block, so check how the migration runner applies migrations and give the index its own migration outside a transaction.
- Red flag about schema plus dependent code in the same deploy: now fine when the deploy waits for the migration to be applied before the new code goes live.
- Down-path rationalization, red flag and verification item rewritten to match fix-forward.
- Kept the expand/backfill/switch/contract worked example and "additive first, destructive last and alone". Hyrum's Law material was already short, so it is unchanged.

## observability-and-instrumentation
- Trimmed to about 30 percent: kept the overview, when-to-use, on-call questions, signal table, "never log secrets or personal data", symptom-based alerting rules, runbooks and test-firing alerts.
- Removed structured-logging code, Express correlation-id middleware, entry-point logging, metrics with `prom-client`, cardinality, OpenTelemetry Node SDK tracing, and the related rationalizations, red flags and verification items.
- Added a short "One synthetic check" subsection, plus a matching verification item.
- Added one sentence saying any monitoring service or SDK is a new external dependency that needs the owner's approval under the dependency policy.
- Removed the reference to `security-and-hardening` (not shipped).
- `references/shared/observability-checklist.md`: removed "from `security-and-hardening`". Otherwise verbatim. It still covers the trimmed material, and the SKILL now calls it upstream's fuller checklist.

## Fixes after review (PR 6)

- `constraint-driven-development/references/floor-guard.md`: pgTAP assertion removal is now detected in SQL tests; paths are read with `core.quotePath=false` and `--`, and an unreadable untracked file exits 2 instead of reading as clean; prose files (`.md`, `.txt`) are not scanned for suppression patterns; `isTest` matches a path segment so `latest_rates.ts` is not a test; a changed CI, lint, test, coverage or TypeScript config file prints a note. The skill text now says moves 2 to 5 are checked by the script and move 1 is a reading of that note.
- `debugging-and-error-recovery`: the chart fallback example uses an error boundary, because try/catch cannot see React render errors.
- `test-driven-development` testing patterns: `jest.fn()` became `vi.fn()` with a note to use the project's mock function.
- `shipping-and-launch`: the error-boundary example no longer sends a user id to an error tracker.
- `performance-optimization` caching example: the `public` Cache-Control line now says it is only for responses identical for every viewer.
- The two `performance-checklist.md` copies are identical again.
- Second review round on the floor-guard fixes: new Exceptions rows in `CONSTRAINTS.md` are still detected (Markdown skipping excepts that file); pgTAP skip and assertion checks apply only to SQL under a `tests/` folder (a migration line such as `has_household_access(...)` is not an assertion); `.eslintignore`, `.semgrepignore`, `.gitleaksignore` and `.constraintsignore` changes print a note; the skill text says move 1 fails only for `CONSTRAINTS.md`; the guard doc names the rename-plus-edit blind spot.
