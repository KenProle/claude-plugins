# asvs

Brings [OWASP ASVS 5.0](https://owasp.org/www-project-application-security-verification-standard/) verification to a new or existing project: scope it, generate a deterministic security test suite, and keep both current as features change. Extracted from a working suite (Ken's Tally app), not designed in the abstract.

| Skill | What it does |
|---|---|
| `/asvs:scope` | Picks the target level (1 or 2) with you and writes `docs/security/asvs.md`: every requirement at that level marked `automated`, `manual`, `N/A` (with a reason a reader can check) or `gap` (with an issue), plus the ids file the coverage check reads, the design-time lookup `docs/security/asvs-design-map.md` and an ADR. |
| `/asvs:harness` | Generates the Playwright security suite the `automated` rows need, each test tagged `@asvs-<id>`; the coverage check that fails CI when an automated row has no test (or a test is skipped, or a template marker is left); the `@prod-safe` guard; and a weekly read-only run against production that is given only the app's address (part of the default setup; it skips itself while the repository is public, since its failures would publish weaknesses). |
| `/asvs:check-change` | For a PR, a branch or an OpenSpec design, maps the change to ASVS sections and says which matrix rows and tests should change, and whether the design's `## Security requirements` section is complete. Read-only. `/dev-workflow:review-pr` runs it as a fourth reviewer when a project has a matrix. |

The suite runs with no LLM: the skills write and update it, and CI runs it.

## What's in here

- `data/asvs-5.0.0/`: OWASP's requirement list (flat JSON), unmodified, pinned to the `v5.0.0_release` tag. CC BY-SA 4.0; see its `NOTICE.md`.
- `labels/asvs-5.0.0-labels.json`: a short label in our own words for each of the 253 Level 1 and 2 requirements, and the chapter files used to link each row to the standard. Level 3 is not supported yet.
- `scripts/asvs-matrix.mjs`: plain Node, no dependency. `skeleton` writes a new matrix and ids file (never overwrites), `refresh` rebuilds a matrix for a new level into a new file keeping every scoped row, `text` prints the standard's wording for requirements while you scope, `summary` recounts the statuses. Tests: `node --test plugins/asvs/scripts/*.test.mjs`.
- `templates/docs/`: the matrix header, the design-time map and two ADRs (the ASVS target, the weekly production run).
- `templates/rules/security-requirements.md`: the canonical wording of the design-time rule (CLAUDE.md, PR template, OpenSpec), shared with `/dev-workflow:new-project`.
- `templates/openspec/`: the `security-verification` capability as an OpenSpec delta (SEC-1 to SEC-11).
- `templates/vite-supabase-vercel/`: the complete harness for a Vite single-page app on Vercel that talks straight to Supabase (Auth with OAuth and PKCE, PostgREST, RPCs, row-level security), laid out like a repository. Every project-specific value is marked `TODO(asvs)`; the coverage check fails until none is left. Other stacks keep the matrix, the coverage check, the tags, the guard and the production runner's shape, and replace the rest by analogy (see `/asvs:harness`).

## Install

```bash
claude plugin install asvs@kenprole-plugins
```

or enable `"asvs@kenprole-plugins": true` in a project's `.claude/settings.json`. `/dev-workflow:new-project` offers it as its `asvs` step.

## Dependencies

The plugin itself has none. The suite it generates needs `@playwright/test`, Chromium and the `supabase` CLI in the project (called through `npx --no`, so nothing is downloaded unpinned); `/asvs:harness` checks the version live under the project's dependency policy and never pins one from a template. The workflow templates pin GitHub Actions by SHA, and the skill re-checks each pin live before use.

## Licence

MIT, except `data/asvs-5.0.0/` (CC BY-SA 4.0). See `NOTICE.md`.
