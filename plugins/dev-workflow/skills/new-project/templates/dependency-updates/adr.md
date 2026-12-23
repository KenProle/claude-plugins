<!-- Template for /dev-workflow:new-project (vulncheck step). Copy to docs/adr/{{NNNN}}-weekly-dependency-updates-and-remediation-time-frames.md
     with the next free number, add its row to docs/adr/README.md, fill every {{…}} and drop this comment.
-->

# {{NNNN}}. Weekly dependency updates with a cooldown, and remediation time frames

- **Status:** Accepted
- **Date:** {{DATE}}
- **Source:** the `vulncheck` step of KenProle/claude-plugins dev-workflow {{PLUGIN_VERSION}}, which carries kenprole/tally ADR 0021 (kenprole/tally#87); `.github/dependabot.yml`, `docs/maintaining.md` ("Dependency updates")

## Context

The `Vulnerability check` job fails pull requests on {{the checker's threshold, for example "high and critical advisories" for `npm audit --audit-level=high`, "any known advisory" for `pip-audit`, "reachable vulnerabilities" for `govulncheck`}}, but nothing proposes updates{{, nothing tracks the advisories below that threshold}} and nothing says how fast a vulnerable package must be fixed (OWASP ASVS 15.1.1). Supply-chain attacks on package registries (compromised maintainer accounts, worms that publish through stolen tokens) are often caught and pulled within days, so taking every release the day it appears carries its own risk.{{ Anything that runs beside a deploy or database secret, for example "The migration job runs the database CLI beside the production database password."}}

## Decision

- **Dependabot proposes {{ECOSYSTEMS, for example "npm"}} and GitHub Actions updates every Monday.** Minor and patch updates come in one grouped pull request per ecosystem, each major in its own,{{ the packages that run beside a secret (NAMES) always in their own,}} and Actions updates in one grouped pull request{{, except the actions that run beside a secret (NAMES), each in its own}}. Each goes through the normal review and CI; nothing merges on its own.
- **Cooldown:** a version is proposed only once it is 7 days old, 14 for a major. Security updates are never delayed.
- **Remediation time frames**, from the day an applicable advisory is published: critical 2 days, high 7, moderate 30, low 90. A version update with no advisory is merged or closed within 30 days. They rely on Dependabot alerts and security updates being on (Settings > Advanced Security).{{ A workflow that holds a secret installs without install scripts, for example "`migrate.yml` installs with `npm ci --ignore-scripts`", so a package arriving in a routine update cannot run code there.}}

## Alternatives considered

- **Daily checks.** More pull requests, each of which takes a review; weekly with security updates outside the schedule keeps the fast path for what matters.
- **One pull request per package.** Clearer to review one at a time, but a dozen pull requests a week for a small project would go unreviewed. Majors{{ and the secret-adjacent packages}} are the updates that most need their own look, so only they are split out.
- **No cooldown, or GitHub's default of 3 days.** Takes releases before most compromised ones are found; 7 days is still well inside the time frames, since security updates skip it.
- **GitHub Actions only, updated monthly** (this template's earlier default). Leaves library updates to someone remembering them.
- **Renovate.** Finer control over grouping and schedules, but another GitHub App with write access to the repository and another external service.

## Consequences

- A routine update reaches `{{DEFAULT_BRANCH}}` 7 to 14 days after its release, and a vulnerable package within its time frame, provided someone reviews the Monday pull requests.
- The cooldown covers only the packages Dependabot bumps; the transitive versions resolved alongside them are checked by reading the lock file diff (`docs/maintaining.md`).
- If Dependabot alerts or security updates are switched off, the moderate and low time frames have nothing tracking them and the critical and high ones can wait for the next Monday plus the cooldown; `docs/maintaining.md` lists the setting.
- Each pull request Dependabot opens runs CI like any other (GitHub's "Dependabot on GitHub Actions runners" page says its own update jobs do not count toward the included minutes; check live. The CI runs its pull requests start do). Grouping keeps that to a few runs a week.
