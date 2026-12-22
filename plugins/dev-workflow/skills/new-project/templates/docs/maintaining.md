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
- Dependabot alerts and Dependabot security updates are on (Settings > Advanced Security). The remediation time frames below rely on them; checked {{DATE_CHECKED}} by {{WHO}}. (Until someone has checked, write "should be on; not yet checked" instead.)
- The daily vulnerability check is a scheduled workflow; GitHub disables schedules after 60 days without repository activity. Re-enable it in the Actions tab if that happens.
- (with the security-scan step) `.github/workflows/security-scan.yml` (job `Security scan`) runs the Claude Security change scan on pull requests into `{{DEFAULT_BRANCH}}` that change a file `.github/security-scan-paths.txt` does not exempt, and passes at once for the rest ([ADR {{SCAN_ADR}}](adr/{{SCAN_ADR_FILE}})). In that list the last matching line wins and a file no line matches is scanned. The decision and the verdict are `.github/security-scan.mjs`, tested by `node --test .github/security-scan.test.mjs` in the job `Security scan tests`. The job takes both from the pull request's base commit, so editing them in a pull request changes nothing until it merges; the pull request that first adds them runs its own copy and says so. It scans the base-to-head range at medium effort with Opus through `anthropics/claude-code-action`, with the `claude-security` plugin from a clone of `anthropics/claude-plugins-official` at a pinned commit, and fails on any verified critical, high or medium finding and on a scan that did not finish, verify, cover the whole change or match the pull request's head. Low findings are counted but do not block; medium blocks because a planted stored XSS in Tally's rollout was rated medium (owner's decision, 2026-12-21). While the repository is private the report is the run's `claude-security-report` artifact, kept 14 days; the job summary shows only counts. A pull request from a fork, and a Dependabot pull request that changes more than workflows and the manifest files named in `.github/security-scan.mjs` (or any Dependabot pull request whose run a person started), cannot use the token and fails with a message: push the commits to a branch of this repository, or run the scan locally (`claude --agent claude-security:claude-security`, then ask for a scan of the branch's changes against `{{DEFAULT_BRANCH}}` at medium effort). The job's limit is 45 minutes; a new push cancels the running scan. A pull request retargeted to `{{DEFAULT_BRANCH}}` from another branch gets no run until its next push. A run that ends without a decision, or a scan without a passing verdict, fails (step "Check the gate decided"), and the job `Security scan tests` is required like the other CI jobs.
- (with the security-scan step) **The scan token.** The job authenticates with the repository secret `CLAUDE_CODE_OAUTH_TOKEN` (Settings > Secrets and variables > Actions), a Claude subscription token made with `claude setup-token` on the owner's machine; scans draw on the owner's Claude usage. It lasts one year. To renew or rotate it: run `claude setup-token`, then `gh secret set CLAUDE_CODE_OAUTH_TOKEN --repo {{OWNER_REPO}}` and paste the token; `gh secret list --repo {{OWNER_REPO}}` shows when it was last set. Once it expires or is revoked, every scan of a sensitive pull request fails until it is renewed. It is deliberately not a Dependabot secret: a Dependabot pull request that bumps `claude-code-action` would otherwise run the new, unreviewed version with it.
- (with the security-scan step) **Adding `Security scan` to the ruleset** waits until it has reported on at least three real pull requests (one that skips, two that scan), so a broken first version cannot block every merge. To upgrade the plugin, change the commit in the workflow's "Fetch the pinned plugin marketplace" step after reading its release notes, and check in the first run's artifact that the stamp still has the fields `.github/security-scan.mjs` reads (the stamp's `mode` changed from `changes` to `scan.changes` in plugin 0.13); the verdict fails closed if one is missing. A pull request that moves the `anthropics/claude-code-action` pin, Dependabot's weekly Actions update included (it passes the gate without a scan), needs the same care before merging: read the release notes, check that its `action.yml` still takes the inputs the workflow passes, and compare its subprocess-isolation step with the workflow's, because the next scan hands the token to that version.
- (with the security-scan step) **Fork pull requests and visibility.** The gate assumes Settings > Actions > General > "Fork pull request workflows in private repositories" never sends secrets to fork pull requests; keep it that way. The report artifact is uploaded only while the repository is private, but artifacts already kept (14 days) become public with the repository: delete the `claude-security-report` artifacts, and the logs of any run re-run with debug logging, before making it public. An `internal` repository counts as private here, though everyone in the enterprise can read it. In a public repository, never re-run the scan with debug logging: the action then prints the agent's full output to the log.

## Dependency updates

Dependabot (`.github/dependabot.yml`) checks {{ECOSYSTEMS_AND_FILES, for example "npm (`package.json` and `package-lock.json`)"}} and the GitHub Actions pins in `.github/workflows/` every Monday at 08:00 UTC. {{Anything pinned by hand that Dependabot does not see, for example "OpenSpec is pinned in `ci.yml` by hand", or drop this sentence.}}

- **What it opens:** one pull request per ecosystem with every minor and patch update, one pull request per major update,{{ one pull request per update of a package that runs beside a secret (NAMES; never grouped),}} and one pull request with every GitHub Actions update{{ except the actions that run beside a secret (NAMES), each in its own}}. Dependabot keeps at most five version-update pull requests open per block of `.github/dependabot.yml`.
- **Cooldown:** a package's new version is not proposed until it is 7 days old (14 days for a major), so a compromised or broken release has time to be noticed and pulled first. It covers only the packages Dependabot bumps: the transitive versions resolved alongside them can be hours old. The cooldown never delays a security update.
- **Security updates:** for a published advisory, Dependabot opens its own pull request at once, outside the schedule{{, including for packages only the lock file names (check live that this holds for the ecosystem)}}, when Dependabot alerts and security updates are on (see Repository settings). The daily `Vulnerability check` fails every pull request while {{the checker's threshold, for example "a high or critical advisory"}} is open, whatever Dependabot does.
- **Reviewing one:** handle it like any pull request: CI green, `/dev-workflow:review-pr`, squash merge. Read the release notes Dependabot links, and for a major update the migration guide; if a major needs code changes beyond the version bump, close the Dependabot pull request and do the upgrade on a branch of its own{{, with an OpenSpec change if it changes behaviour (with OpenSpec)}}. The dependency policy (`.claude/rules/dependencies.md`) applies to the versions it proposes as to any other upgrade. In the lock file diff, look for packages new to the tree, new install scripts (they run on every install in CI and on your own machine){{, new executables that could shadow a tool a secret-holding workflow runs}} and versions published in the last few days, which the cooldown does not catch.{{ The code that runs beside a secret (NAMES, and the action pins that workflow uses) changes with its update: read the release notes before merging, since it first runs at that workflow's next run, not when it merges.}}
- (with the security-scan step) Dependabot pull requests get no repository secrets, so the `Security scan` check passes one without a scan only when it changes nothing but workflows and the manifest files named in `.github/security-scan.mjs`; one that bumps `anthropics/claude-code-action` needs the checks in Repository settings above before merging.
- (for a private repository on GitHub Free) Dependabot's own update jobs do not count toward the included Actions minutes (GitHub's "Dependabot on GitHub Actions runners" page; check live), but each pull request it opens runs CI like any other; grouping keeps that to a few runs a week.
- **Skipping an update:** comment `@dependabot ignore this major version` (or `this minor version`, `this dependency`) on a single-update pull request, or `@dependabot ignore <dependency> major version` on a grouped one, and say why in a comment first. `@dependabot show <dependency> ignore conditions` lists what is ignored, and `@dependabot unignore <dependency>` on a grouped pull request lifts it.

### Remediation time frames

Why these numbers: {{ADR_LINK}}. From the day an advisory that applies to {{PROJECT_NAME}} is published (a Dependabot alert, {{the stack's audit command}}, or the GitHub Advisory Database):

| Severity | Fixed on `{{DEFAULT_BRANCH}}` within |
|---|---|
| Critical | 2 days |
| High | 7 days |
| Moderate | 30 days |
| Low | 90 days |

An advisory that does not apply (for example, a development-only package whose vulnerable code never runs in the build) is dismissed in the Dependabot alert with the reason. When no fixed version exists in time, record the risk and the workaround in an issue{{ labelled `asvs` and linked from row 15.2.1 of `docs/security/asvs.md` (with the asvs step)}}. A version update with no advisory is merged or closed within 30 days of Dependabot opening it.

## Incidents

When something breaks in production, check the live system first (the deployed version, the production database) and say what was verified and what is a guess. Afterwards, write a postmortem in [`postmortems/`](postmortems/) from [the template](postmortems/TEMPLATE.md) and turn its action items into issues.
