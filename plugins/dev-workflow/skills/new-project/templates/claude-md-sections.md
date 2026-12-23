<!-- Template for /dev-workflow:new-project. Fill every {{…}} for the project and
     delete what doesn't apply; never leave a placeholder in a project's CLAUDE.md.
     Bullets marked (if …) are kept only when that condition holds.
     {{CI_JOBS_POINTER}} names the required CI jobs and where they are described, for example
     " (jobs `Build` and `Vulnerability check`; see `docs/maintaining.md`)"; empty without CI.
     CLAUDE.md loads in every session, so it keeps only what every session needs. Rules for
     certain files go in .claude/rules/ (templates in rules/), procedures in docs/. -->

## Where things are

<!-- Keep the docs/ sentence only with the `docs` step; the .claude/rules/ sentence always. -->

[`docs/README.md`](docs/README.md) maps the docs: {{specs in `openspec/specs/` (what the project does), }}decision records in `docs/adr/` (why), `docs/glossary.md` (the words), `docs/maintaining.md` (releases, migrations, repository settings), `docs/postmortems/`. Rules for certain files load from `.claude/rules/` when you read or edit matching files: {{RULES_LIST}}.

## Architecture

<!-- About ten lines an agent can't get from a quick look at the tree: how the parts talk to
     each other, where access control lives, what stands in for external services in tests.
     Verify each line against the code. Skip if /init already wrote this. -->

{{ARCHITECTURE}}

## Planning and decisions

<!-- Keep the OpenSpec bullet whenever the project uses OpenSpec, and the docs/ and ADR parts only with the `docs` step; drop the section if neither applies. -->

- Features are specified before they're built, with OpenSpec (`/opsx:explore`, `/opsx:propose`, `/opsx:apply`, `/opsx:archive`; rules in `.claude/rules/openspec.md`). The backlog is GitHub issues.
- New or changed behaviour, schema or access rules, a new external service, a dependency that shapes the design, and anything touching sign-in or secrets need an OpenSpec change; a small library justified in the PR description (see the dependency policy), bug fixes that restore specified behaviour, copy, docs and Dependabot bumps need only a PR.
- A change that makes a lasting decision links or adds an ADR, and a change to behaviour or procedure updates the matching doc in the same PR.
- (with the asvs step) Security requirements are named at design time: every change has a `## Security requirements` section (in its design, or its proposal when there is no design) listing the ASVS 5.0 sections it touches and the rows of `docs/security/asvs.md` it adds or changes (lookup: `docs/security/asvs-design-map.md`). A PR that does anything a row of that map names updates those matrix rows in the same PR, or says why none change. Tests name their ASVS rows with `@asvs-<id>` tags; a gap is an issue and a `gap` row, never a skipped test.
- (with the threat-model step) A change that adds a trust boundary, an external service, a sign-in method, a secret, a new kind of personal data, or changes access rules updates the threat model (`docs/threat-model.md`) in the same PR; re-run the threat model (a Grim Prompter quick review; its change review only where the last run's `threat-model/` folder was kept) when a change is large enough to move the boundaries, and its full deep review before a major milestone and about once a year.

## Pull requests and reviews

<!-- Synced from KenProle/claude-plugins dev-workflow {{PLUGIN_VERSION}} template on {{DATE}}. Compare with the template before changing these rules. -->

- Changes go through pull requests, so each one is documented: work on a branch, open a PR whose description says what changed and why (link the OpenSpec change if there is one), and let CI pass{{CI_JOBS_POINTER}}. Never commit straight to `{{DEFAULT_BRANCH}}`.
- Before merging, run `/dev-workflow:review-pr <N>`. It runs `/code-review`, `/security-review` and `/sec-context:review` on the PR in fresh agents (not the session that wrote the change) and records what each found, or that it found nothing, as PR comments. Fix each real finding or note in the PR why it's deferred; deferring needs the repo owner's agreement. Re-review after fixes that touch the security-sensitive areas below. A docs-only PR can skip both security reviews but not the code review.
- (with the security-scan step) CI also runs the check `Security scan` (`.github/workflows/security-scan.yml`, ADR {{SCAN_ADR}}): on a PR into `{{DEFAULT_BRANCH}}` that changes a file `.github/security-scan-paths.txt` does not exempt ({{SCANNED_SUMMARY, for example "app code in `src/`, the database, workflows, package files, `.env*` and Claude configuration"}}), it runs the Claude Security change scan with the `CLAUDE_CODE_OAUTH_TOKEN` repository secret and fails on any verified critical, high or medium finding or on a scan that did not finish, verify or cover the change. Other PRs pass at once. The decision program (`.github/security-scan.mjs`) and the path list are read from the PR's base commit, so a PR cannot exempt itself. PRs from forks, and Dependabot PRs other than its own updates of workflows and manifest files, cannot use the token, so they fail it. A PR that moves the `claude-code-action` pin (Dependabot's included) is merged only after the checks in `docs/maintaining.md`, since the next scan hands the token to that version. The gate does not replace `/dev-workflow:review-pr`: the three reviews still run before every merge, and a PR that edits the gate's workflow is trusted only after them. Details and renewing the token: `docs/maintaining.md`.
- The plugins come from the `kenprole-plugins` marketplace, which `.claude/settings.json` enables for this project; install them once per clone with `claude plugin install dev-workflow@kenprole-plugins --scope project` (and the same for `sec-context`{{TRIM_REAPER_INSTALL}}). `.claude/settings.json` also enables Anthropic's `security-guidance@claude-plugins-official` from the deliberately unpinned `claude-plugins-official` marketplace (see `.claude/rules/dependencies.md`); install it the same way. Its hooks check each edit, and review each turn's diff (with this project's rules from `.claude/claude-security-guidance.md`, read when the session works from the repository's top folder) and each commit on Opus; it needs Python 3.10 or later with `pip`.
- (with the edit-check step) A `PostToolUse` hook (`.claude/hooks/post-edit-check.mjs`, registered in `.claude/settings.json`) checks each file Claude edits: UTF-8 text, no merge-conflict markers, no lines written as literal `\n` escapes, JSON that parses, and {{EDIT_CHECKS, for example "`oxlint` on TypeScript and JavaScript files"}}. When it reports a problem, fix the file before going on. Keep its `CHECKS` table in step with the project's linters and compilers, and each check fast on one file.
- Merge with squash so `{{DEFAULT_BRANCH}}` keeps one commit per change. The PR title and body become the commit, so write the title like the existing history and update both when review fixes change what the PR does. Bring a branch up to date by merging `{{DEFAULT_BRANCH}}` into it, not by rebasing and force-pushing.
- (for a private repository on GitHub Free) GitHub Actions: the account's private repositories share GitHub Free's $12 of runner time a month (each job rounded up to a whole minute); when it runs out, jobs are refused until the billing cycle resets, unless a budget allows paid use. Keep workflows within it: one start of a slow setup (database stack, browser) per CI run, small jobs on `ubuntu-slim` (1 CPU, no Docker, 15-minute cap; keep stack, browser and security-scan jobs on `ubuntu-latest`), a new push cancels a pull request's older runs, documentation-only changes may skip the slow steps (decided inside the job; security checks of code, schema, hosting or configuration never skip), and weigh the monthly minutes before adding a workflow or a schedule (a job every 30 minutes bills at least 1,440 minutes a month: $2.88 on `ubuntu-slim`, $8.64 on `ubuntu-latest`; check current rates live).
- (if a ruleset is set up and enforced; on GitHub Free private repositories it is not, so say that instead) `{{DEFAULT_BRANCH}}` is protected by a ruleset that requires a pull request and the CI jobs named {{REQUIRED_CHECKS}}. Renaming a job means updating the ruleset too{{, see `docs/maintaining.md` (with the docs step)}}.

Before writing or changing any code that falls under `/sec-context:guide`'s description, load it for that topic first. This applies everywhere in the project, not only in the areas below. Its description is the full list; common cases are parsing untrusted input, subprocesses, file paths, credentials and tokens, HTML, endpoints, headers and dependencies. Without the plugin, say so and carry on.

Security-sensitive areas to review closely:
{{SECURITY_SENSITIVE_AREAS}}
<!-- e.g. code that runs subprocesses or builds shell commands; file paths built from input;
     authentication, sessions and secrets; parsing of untrusted input; network calls to
     user-chosen hosts; install scripts that run with elevated rights. Name the real files. -->

## Database

<!-- Keep only if the project has a database with migrations. -->

- {{One line on how a merge reaches the production database, for example: "Merging to `main` applies new migrations to production and deploys the app at the same time."}} Migrations are additive{{, and code that needs new schema merges in a later PR than its migration}}.
- Agents never run commands against the production database (`{{REMOTE_COMMAND_FLAGS}}`), including tests that would write to it.
- Rules for writing migrations: `.claude/rules/database.md`. The owner's commands and the release procedure: `docs/maintaining.md`.

## Third-party dependencies

The full policy is in `.claude/rules/dependencies.md` (it loads when you touch {{the manifest files, workflows or a change's `design.md`}}; read it before proposing a library or running an install or upgrade). In short:

- Minimize dependencies; prefer {{STDLIB}}, platform APIs or what the project has. Record the justification for any library ({{JUSTIFICATION_PLACE}}).
- Before adding or upgrading: verify the package name and publisher live ({{REGISTRIES}}), inspect the transitive tree, check the license (the project is {{LICENSE}} and is distributed as {{DISTRIBUTION}}) and the advisories ({{ADVISORY_SOURCES}}).
- Never pick package names, versions or commit hashes from memory. If you can't verify, stop and report.
