<!-- Template from the asvs plugin. Number it as the project's next ADR, fill every placeholder, cut
     what does not apply (for example the Data API lines without one), and list it in docs/adr/README.md.
     Delete this comment. -->

# {{NUMBER}}. Verify against OWASP ASVS 5.0 Level {{LEVEL}} with a security test suite

- Status: Accepted
- Date: {{DATE}}
- Source: {{SOURCE}}

## Context

{{PROJECT}}'s security checks were reviews (secure-coding guidance before risky code, the reviewers in `/dev-workflow:review-pr`, the threat model) and {{EXISTING_TESTS}}. Nothing checked the running system from outside, the way an attacker sees it, and nothing listed which security requirements the app is meant to meet, so a gap could only be found by someone thinking of it.

## Decision

- {{PROJECT}}'s target is **OWASP ASVS 5.0 Level {{LEVEL}}**. {{LEVEL_REASON}}
- [`docs/security/asvs.md`](../security/asvs.md) is the record. It has one row per requirement with a status (`automated`, `automated-local`, `pgTAP`, `unit`, `manual`, `N/A`, `gap`) and the proof. Labels are in our own words, because the standard is CC BY-SA 4.0.
- **Every requirement a test can reach gets one** in the security suite (`e2e/security/`, Playwright against the local stack and the built app), run on every pull request in the `Security tests` job. The suite is deterministic: no LLM runs in it. `{{COVERAGE_COMMAND}}` ties tests and rows together by `@asvs-<id>` tags.
- **A gap is an issue and a `gap` row, never a skipped test.** The suite has no `skip`, `fail` or `fixme`, so a green run means every `automated` row holds.
- The suite writes only to the local stack. The tests that only read carry `@prod-safe`, and a weekly run checks them against production ({{PRODUCTION_ADR}}).
- New changes name the ASVS sections they touch at design time, using [`docs/security/asvs-design-map.md`](../security/asvs-design-map.md).
- The reviews stay. They find what a fixed list of tests cannot.

## Alternatives considered

- **An LLM security review on a schedule instead of tests.** Not repeatable, and it cannot prove a check still holds after each change.
- **A DAST scanner such as OWASP ZAP as the harness.** Generic findings with no notion of the app's tenants or roles, so it cannot test the authorisation rules that matter most. It may join later for the production run.
- **Another level.** {{OTHER_LEVELS}}
- **Signing test users in through the real identity provider, or minting tokens with the local signing secret.** The first needs credentials in CI and fights the provider's bot checks; the second has no refresh token or session, so sign-out cannot be tested.

## Consequences

- The matrix makes the gaps visible. They are the to-do list, not a failure of the suite.
- A new table or function the Data API exposes fails the suite until it is covered, which makes adding one a little slower on purpose.
- A pull request needs Docker, Chromium and a few more minutes of CI.
