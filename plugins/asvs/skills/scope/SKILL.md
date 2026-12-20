---
name: scope
description: Scope a project against OWASP ASVS 5.0 - pick the target level, then write docs/security/asvs.md with every requirement at that level marked automated, manual, N/A (with a checkable reason) or gap (with an issue), plus the ids file the coverage check reads and the design-time lookup. Use when asked to scope ASVS, start an ASVS matrix, pick an ASVS level, or re-scope after a big change (new sign-in method, multi-tenancy, files, payments).
argument-hint: "[level 1|2] [--refresh]"
---

# Scope a project against ASVS 5.0

The user invoked this with: `$ARGUMENTS`.

The result is a record, not a certification: one row per requirement saying how the project meets it and where the proof is. It is the input to `/asvs:harness` (which writes the tests the `automated` rows need) and `/asvs:check-change` (which keeps it current).

**Paths.** The plugin's folder is two levels above this skill's folder (`${CLAUDE_PLUGIN_ROOT}` where it is set). Below, `<plugin>` means that folder. Its `scripts/asvs-matrix.mjs` is plain Node with no dependency.

**The standard's text.** `<plugin>/data/asvs-5.0.0/` holds OWASP's requirement list (CC BY-SA 4.0). Read requirements with `node <plugin>/scripts/asvs-matrix.mjs text <id or prefix>` (for example `text 6.3`, `text V8`). Never copy that text into the project: the matrix uses the plugin's own short labels, and a proof cell describes the project, not the standard.

## 1. Survey, change nothing

Find out, from the code first and the user second:

- Stack: languages, frameworks, how it is built and hosted, what runs in the browser and what on a server, the database and how access is controlled (row-level security, server checks), the data API (REST, GraphQL, RPC, WebSocket).
- Sign-in: who signs people in (an outside identity provider, passwords, email links, codes), whether there is a second factor, how sessions are kept (cookie, localStorage, server session) and ended.
- Data: what personal or financial data it holds, how many tenants (one family, many organisations), roles.
- What exists already: a threat model (`docs/threat-model.md`), ADRs, specs, unit and database tests, CI, security headers, a dependency policy.
- Whether `docs/security/asvs.md` already exists. If it does and `--refresh` was not given, stop and offer `/asvs:check-change` or a refresh (step 7) instead; never overwrite it.
- Whether the repository is public (`gh repo view --json visibility`, or the host's equivalent). In a public repository the matrix, its `gap` rows and the gap issues are public: they tell anyone which requirements the app does not meet yet. Say so before writing anything, and agree with the user how to handle it (ask once). The usual answer: the matrix and the issues name the requirement and the area in a line ("1.2.5: no check on X yet"), never how to exploit it, and an exploitable gap's details go in a private security advisory or a private tracker until fixed.

## 2. Pick the level

Recommend one and ask once (`AskUserQuestion`), unless `$ARGUMENTS` named it:

- **Level 1** for an app with no personal data beyond a sign-in, or an internal tool with a handful of trusted users.
- **Level 2** for personal, financial or health data, more than one tenant, or anything open to the public. This is the usual answer.
- **Level 3** is for critical systems and is not supported by this plugin yet (it has no labels for those rows); say so if asked.

The level and why go in an ADR (step 5).

## 3. Write the skeleton

```
node <plugin>/scripts/asvs-matrix.mjs skeleton --level <1|2> --project "<name>" --out docs/security \
  --date <today> --adr "[ADR <n>](../adr/<n>-verify-against-asvs-level-<level>.md)" \
  [--suite-dir e2e/security] [--prefix SEC] [--coverage-command "npm run test:asvs-coverage"]
```

It writes `docs/security/asvs.md` (the header, the status rules, a summary block and one table per ASVS section, every row `todo`) and `docs/security/asvs-5.0.0-ids.json` (ids and levels only). It refuses to overwrite either file.

If the project has no database tests, delete the `pgTAP` status row from the header (and later from the coverage check's `STATUSES`); a project with another database test tool renames it.

## 4. Scope every row

Work chapter by chapter. For each row read the requirement (`text <id>`), then set the status and write the proof. Read the code for each claim; never fill a row from what an app like this usually does.

| Status | When | Proof cell |
|---|---|---|
| `automated` | A test in the security suite can prove it on every pull request. If the harness doesn't exist yet, mark it anyway: `/asvs:harness` writes the test, and the coverage check fails until it does | the scenario id (`SEC-4.2`) and the file (`e2e/security/...`) it will live in |
| `automated-local` | As `automated`, but the test runs against a local stand-in for the host (headers, served files, HTTP methods), so it proves the configuration, not the host | the scenario and file |
| `pgTAP` / `unit` | An existing database or unit test proves it | the test file in backticks (the coverage check makes sure it exists) |
| `manual` | A person must check it (a dashboard setting, a document). This is not proof | the exact check: where to look and what to see. Add "checked <date>: <result>" only for a check you actually made |
| `N/A` | It does not apply | a reason a reader can check, ideally a command (`grep -rn "new RegExp" src` finds nothing) or a file. "Not used" is not a reason |
| `gap` | The project does not meet it | the issue (`#123`). Group related gaps into a few issues; don't open one per row |

Rules:

- A requirement a test can reach gets a test. Prefer `automated` over `manual` wherever the running app or its configuration can be asked.
- A gap is an issue and a `gap` row, never a skipped test.
- Write labels and proofs in your own words. Escape a `|` inside a cell as `\|`.
- Ask the user before opening issues (one list, one yes). In a public repository, write them as agreed in step 1. Until then the gap rows say `gap` with "issue to open" and the summary lists them; the coverage check fails until each has its number.
- Rows that only production can prove (HSTS, certificates, what the host answers) are `manual` until the weekly production run exists, then `automated` with the production scenario (`SEC-11.4`).

Then run `node <plugin>/scripts/asvs-matrix.mjs summary docs/security/asvs.md --write`, and list the open gap issues under the summary.

## 5. The design-time lookup and the ADR

- Copy `<plugin>/templates/docs/security/asvs-design-map.md` to `docs/security/asvs-design-map.md` and fill it: the project's name, level and ADR, each row's third column in the project's own terms (its sign-in, data API, host, tests), rows for things the project cannot do removed, and the sections that are `N/A` today listed at the end (check each with the matrix). No `{{...}}` may remain.
- Write the ADR from `<plugin>/templates/docs/adr/verify-against-asvs.md` (number it as the next ADR, fill every placeholder, link it from `docs/adr/README.md`). If the project has no `docs/adr/`, put the decision in the PR description and in the matrix's header instead.
- Add the matrix and the map to `docs/README.md` if the project has one.
- Add the design-time rule (changes name their ASVS sections; a PR that does anything a row of the map names updates the matrix rows or says why none change) with the wording in `<plugin>/templates/rules/security-requirements.md`: the CLAUDE.md line, the PR template box and, with OpenSpec, the `openspec/config.yaml` rules and the `.claude/rules/openspec.md` line. Look first: a file that already has the rule (because `/dev-workflow:new-project` added it) is left alone, so nothing appears twice.

## 6. Finish

When `/dev-workflow:new-project` runs this skill, stay on its branch and leave the commit and the PR to it. Otherwise work on a branch and open one PR with the matrix, the ids file, the map, the ADR and the rule lines (this is a docs and rules change, but rules files steer agents, so run every reviewer with `/dev-workflow:review-pr`). Tell the user the counts per status, the gap issues (opened or proposed), and that `/asvs:harness` is next: until it runs, the `automated` rows have no tests.

## 7. Refresh (`--refresh`)

For a level change, or after the plugin's labels change. The script never overwrites the matrix; it writes a new file to compare:

```
node <plugin>/scripts/asvs-matrix.mjs refresh docs/security/asvs.md --level <1|2> --out <scratch dir>/asvs.md
```

It keeps the header and every row the matrix has (status, proof, label), adds the requirements it lacks as `todo`, and lists the rows no longer in scope. Text between or after the tables is not carried over: compare the two files and copy back anything that belongs.

1. Move the new file over `docs/security/asvs.md` once the comparison is clean.
2. Scope each new `todo` row as in step 4. For each dropped row, remove its `@asvs-<id>` tags from the tests (the coverage check names stray tags) and close or re-scope its gap issue.
3. For a level change: update the header's level and scope sentence, write a new ADR that supersedes the old one, set `TARGET_LEVEL` in `scripts/asvs-coverage.mjs`, and update the design map's `N/A` list.
4. Run the summary (`summary docs/security/asvs.md --write`) and the coverage check, then finish as in step 6.
