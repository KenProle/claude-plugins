<!-- Template from the asvs plugin. Number it as the project's next ADR, fill every placeholder, and list
     it in docs/adr/README.md. Delete this comment. -->

# {{NUMBER}}. Check production weekly with only what a visitor has

- Status: Accepted
- Date: {{DATE}}
- Source: {{SOURCE}}

## Context

The security suite ({{ASVS_ADR}}) runs on every pull request against the local stack and a local server that applies the host's header configuration. Some requirements only production can show: what the host's edge adds or answers (HSTS, TRACE, directory listings), and whether the live database's grants still match the migrations. A setting changed in a dashboard would go unnoticed until someone looked. Pointing tests at production risks writing to real data, and a guard inside the test process cannot be the boundary on its own: a test can always import another library.

## Decision

- A **weekly** GitHub Actions run (`.github/workflows/production-security.yml`, and on demand) runs the `@prod-safe` tests against production, plus checks only production can answer (`e2e/security/production.spec.ts`).
- The run is given **only production's address**. It reads the {{BACKEND}} URL and the publishable key from the app's own JavaScript, as any visitor's browser does. The job uses no GitHub environment and no secret; the runner refuses to start if its environment holds a secret, and starts Playwright with only paths and the public values. That process cannot write to or read private data, whatever a test does: the boundary is the credentials, not the guard.
- The guard stays as a tripwire with a real Playwright self-test, so a test that tries to write or send a token fails on every pull request before it reaches production.
- A failure **opens an issue** (or comments on the open one) naming the failed tests and their ASVS ids; a later passing run says so on it. The owner closes it.

## Alternatives considered

- **Repository variables or secrets for the backend URL and key.** Needs a settings change and can drift from what production ships; reading the bundle checks the real key and needs nothing configured.
- **A production test account for signed-in checks.** Would put a real session in CI and write rows to the production database. Signed-in behaviour stays proved on the local stack.
- **Running the production checks on every pull request.** Makes unrelated pull requests fail on production drift. Only a pull request that changes the production harness runs them, without opening an issue.

## Consequences

- Rows that only production proves (HSTS 3.4.1, certificates 12.2.2, listings 13.4.3, TRACE 13.4.4) and the `automated-local` rows the weekly run also covers can be `automated`.
- A drift is found within a week. An outage at run time also opens an issue; one retry absorbs a single network blip.
- The run depends on the bundle shape: one backend URL and one publishable key in the scripts `index.html` loads. A build change that splits or renames them fails the run loudly rather than skipping it.
- Signed-in authorisation is still only proved locally.
