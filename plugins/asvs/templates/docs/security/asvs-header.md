# ASVS 5.0 Level {{LEVEL}} matrix

How {{PROJECT}} meets each requirement of the OWASP Application Security Verification Standard, version 5.0.0, at Level {{LEVEL}} ({{SCOPE}}). The decision to aim at Level {{LEVEL}} and keep this record is {{ADR}}; the tests it points to are the [security suite](../../{{SUITE_DIR}}/), and their names start with the scenario id (prefix {{PREFIX}}).

- **The standard:** [OWASP Application Security Verification Standard](https://owasp.org/www-project-application-security-verification-standard/), version 5.0.0 (May 2025), licensed [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). The labels below are written in our own words, not copied from it; the chapter and section headings are the standard's own titles, used with credit under that licence; each id links to the requirement's section in the standard. `docs/security/asvs-5.0.0-ids.json` keeps only ids and levels, read from OWASP's published list.
- **Built:** {{DATE}}, from the repository at the commit that adds this file. Requirements above Level {{LEVEL}} are out of scope.
- **Not a certification.** A status says how {{PROJECT}} meets a requirement and where the proof is. Nothing here was assessed by anyone outside the project.

## Statuses

| Status | Meaning | Proof column holds |
|---|---|---|
| `automated` | A test in the security suite proves it on every pull request | the {{PREFIX}} scenario and its file |
| `automated-local` | Proved on every pull request, but against a local stand-in for the hosting (for example a server that applies the host's header configuration), so it covers the configuration and the built files, not what the host adds. It becomes `automated` when the same test runs against production | the {{PREFIX}} scenario and its file |
| `pgTAP` | A database test proves it | the test file |
| `unit` | A unit test proves it | the test file |
| `manual` | A person checks it; this is **not** proof. Where a date says "checked", the check was made on that date and the result is stated; otherwise it has not been checked yet | the check to make |
| `N/A` | The requirement does not apply to this app | the reason, which can be checked |
| `gap` | {{PROJECT}} does not meet it | the issue |

Rules: a requirement a test can reach gets a test; a gap is an issue, never a skipped test; `N/A` needs a reason a reader can check. `{{COVERAGE_COMMAND}}` fails when an `automated` or `automated-local` row has no test tagged `@asvs-<id>`, when a tag names a row with another status, when an id is missing or above Level {{LEVEL}}, and when a status lacks its proof. A row still marked `todo` has not been scoped yet and fails the check.

## What the matrix says in short

<!-- asvs-summary:start -->
<!-- asvs-summary:end -->

Open gap issues:

- None yet.
