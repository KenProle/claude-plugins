<!-- Template for /dev-workflow:new-project (security-scan step). Copy to docs/adr/{{NNNN}}-gate-risky-pull-requests-with-a-claude-security-scan.md
     with the next free number, add its row to docs/adr/README.md, fill every {{…}} and drop this comment.
-->

# {{NNNN}}. Gate risky pull requests with a Claude Security scan

- **Status:** Accepted
- **Date:** {{DATE}}
- **Source:** the `security-scan` step of KenProle/claude-plugins dev-workflow {{PLUGIN_VERSION}}, which carries the gate from kenprole/tally (PR 174, its ADR "Gate risky pull requests with a Claude Security scan") and KenProle/chainguard-mcp (PR 15)

## Context

Every pull request gets three reviews before it merges (`/dev-workflow:review-pr`), but they run by hand from a session, so they depend on someone remembering and are not a CI check. Many pull requests are written by agents. The Claude Security plugin's change scan reads a diff the way a security researcher would and has each finding challenged by a verification panel, and it runs headless in GitHub Actions. {{How the owner pays for Claude: for example "The owner has a Claude subscription and no API key."}}

## Decision

- A CI job, **Security scan** (`.github/workflows/security-scan.yml`), runs on every pull request into `{{DEFAULT_BRANCH}}`. It runs the Claude Security change scan only when the pull request changes a file that `.github/security-scan-paths.txt` does not exempt (documentation, tests and styles are exempt; anything the list does not name is scanned); otherwise it passes at once, so it can be a required check.
- It **fails** on any verified critical, high or medium finding, including one the scan judges older than the change, and on any scan that cannot vouch for itself (missing or malformed stamp, not verified, a lost researcher, a narrowed or partial scan, a stamp for another commit or range). The verdict is computed from the plugin's revision stamp by `.github/security-scan.mjs`, not from the model's words. Low findings are counted but do not block; medium blocks because a planted stored XSS in Tally's rollout was rated medium (owner's decision, 2026-12-21).
- The decision program and the path list come from the pull request's **base commit**, so a pull request cannot exempt itself by editing them. Their tests (`.github/security-scan.test.mjs`, plain `node --test`) run in a separate job, `Security scan tests`, which holds no secret.
- It authenticates with a **Claude subscription token** (`claude setup-token`) stored as the repository secret `CLAUDE_CODE_OAUTH_TOKEN`, passed to `anthropics/claude-code-action` pinned to a commit. The plugin comes from a clone of `anthropics/claude-plugins-official` at a pinned commit, so the scan changes only when a pull request here changes that commit. It scans at medium effort with Opus.
- Only pull requests from branches of this repository get the token, as long as the repository's Actions setting for fork pull requests in private repositories never sends them secrets (an assumption the gate cannot check from inside; `docs/maintaining.md`); forks, and Dependabot pull requests that change more than workflows{{ and the root manifest files}}, fail with a message. The scan step turns on the action's environment scrub and bubblewrap isolation and denies Claude's file tools `/proc`, so the scan's Bash commands and file reads do not reach the token (checked in Tally's probe run, kenprole/tally PR 174; they do see the job's read-only `GITHUB_TOKEN`).
- Findings go to the run's `claude-security-report` artifact, kept 14 days, and only while the repository is private: a public artifact would publish weaknesses before they are fixed, so a public repository's runs keep only the job summary's counts, and the owner reruns the scan locally to read the findings. Not to code scanning, which a private repository needs GitHub's paid Code Security for.
- The gate adds to the three reviews; it does not replace them.

This adds Anthropic as a service used by CI only: it sees the repository's code and diffs, never the project's users' data.

## Alternatives considered

- **The plugin's own GitHub Action** (`anthropics/claude-plugins-official/plugins/claude-security`, plugin 0.13). It is the supported route and runs the scan in a sandbox with its own verdict, but it takes an API key or workload identity federation, not a subscription token. Worth moving to if the owner has an API account.
- **Scanning every pull request.** Costs usage on docs and test changes.
- **A workflow-level `paths:` filter.** A required check whose workflow never starts stays pending and blocks the merge.
- **Uploading findings to code scanning (SARIF).** Code scanning on a private repository needs GitHub's paid Code Security.
- **Blocking only critical and high findings.** In Tally's rollout a planted stored XSS was found but rated medium, so that gate let it through. Blocking on medium costs some false stops, which a reviewer clears by reading the report.
- **Advisory only, not failing the check.** The point is to stop a verified finding from merging unread.

## Consequences

- Most pull requests that change code are scanned, at the cost of minutes to tens of minutes per push and of the owner's Claude usage. A rate-limited or expired token fails the check closed.
- The token must be renewed yearly (`docs/maintaining.md`). It is a repository secret, so any branch's workflow can read it; it can only make model requests and can be revoked.
- The workflow file itself comes from the pull request under `pull_request`, so a pull request that edits it can drop the gate. Such a change is scanned and gets the three reviews, which read the workflow diff first.
- The scan agent writes the stamp the verdict reads, and it runs on a runner with sudo and open network. A scan subverted by text in the diff could forge a pass, or try to reach the token despite the isolation; only people who can push open scanned pull requests, and the reviews still run.
- Scans are nondeterministic; a re-run can disagree. A verified finding that appears once is still worth reading.
- The plugin's stamp format can change between releases (its `mode` went from `changes` to `scan.changes` in 0.13). The verdict fails closed when a field it reads is missing, so an upgrade that changes the stamp fails the check rather than passing it.
