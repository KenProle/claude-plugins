<!-- Template from the asvs plugin, extracted from the first project that used it. Fill it for this
     project: name its sign-in method, data API, host and tests in the third column, delete rows for
     things the project cannot do, and list the sections that are N/A today at the end. Delete this
     comment. /asvs:check-change reads this file when the project has one. -->

# ASVS at design time

A lookup from the kinds of change {{PROJECT}} makes to the ASVS 5.0 sections they touch, so a change names its security requirements when it is designed, not only when a reviewer finds a gap. The record of how {{PROJECT}} meets each requirement is the [matrix](asvs.md); the decision to aim at Level {{LEVEL}} is {{ADR}}.

This is a map, not a checklist: find the rows for what your change does, open those sections in the matrix, and read only their rows.

## How to use it

1. **In the change's design** (OpenSpec `design.md`, or `proposal.md` when the change has no `design.md`; without OpenSpec, the PR description), write a `## Security requirements` section. For each kind of change below that applies, name the ASVS sections, and for each section the matrix rows the change adds to or changes: a new test (tagged `@asvs-<id>`), a status that moves (for example `gap` to `automated`, or `N/A` to something real because the app now does the thing), a new or changed `N/A` reason, or a new `gap` with its issue. A short table works:

   | ASVS section | What the change does there | Matrix rows |
   |---|---|---|
   | V8.2 | New `notes` table, scoped to the tenant by row-level security | 8.2.2 stays `automated`: SEC-4.2 gains the table |
   | V2.1, V2.2, V1.3 | Notes limited to 500 characters | 2.1.1 `manual`: the limit is written in the spec; 2.2.1: a new database test; 1.3.3's proof names the new limit |

2. **A change that touches none of these** says so in one line with the reason, for example "None: copy and spacing only; no data, sign-in, header or dependency change."
3. **In the tasks**, each row the design says will change gets a task: the test that proves it, and the edit to `docs/security/asvs.md` (status, proof, and the summary counts). `{{COVERAGE_COMMAND}}` checks the tags and proofs once the matrix changes.
4. **In the pull request**, the template's ASVS box is ticked when the matrix is updated, or the PR says why no row changed. A pull request with no design (a fix, a dependency bump) uses the same map.

A requirement that newly applies and that a test can reach gets a test. One that {{PROJECT}} does not meet yet is a `gap` row and an issue, never a skipped test.

## The map

| When the change... | Look at these ASVS sections | What usually changes in the matrix |
|---|---|---|
| **Touches sign-in**: the sign-in method, identity provider or auth settings, redirect URLs, invitations or who may join | V6.1, V6.3, V6.8 (authentication); V10.1, V10.2, V10.5 (OAuth and OIDC client); V7.6 (federated re-authentication); V3.7 (3.7.2, the redirect allow-list) when redirect URLs change. Adding a password, email link, one-time code or second factor also brings in V6.2, V6.4, V6.5 and V6.6 | The sign-in tests (PKCE, tokens out of URLs) and the `manual` rows that describe the sign-in paths. A new sign-in path or factor reopens the multi-factor row (6.3.3), and V6.2 and V6.4 to V6.6 rows that were `N/A` because only an outside provider signs people in lose that reason |
| **Touches sessions**: how long a session lasts, sign-out, what is remembered on the device | V7 (session management); V9 (tokens); V14.3 (client-side data); V3.3 (cookies) if anything moves into a cookie | The sign-out tests and 14.3.1; session `gap` rows when the change addresses them |
| **Adds or changes a table, column, view, policy, RPC or privileged function** | V8.1 to V8.4 (authorisation); V2.1, V2.2, V2.3 (documented limits, validation and business rules); V1.3 (length limits); V15.3 (defensive coding, mass assignment); V4.3 (GraphQL, if exposed); V1.2 (parameterised queries, dynamic SQL) | The exposed-objects test (SEC-4.4) fails for a new exposed table, view or RPC until it is in the suite's covered list; a new column, a changed policy or a privileged function that is not exposed is not seen by it and needs its own test (Data API or database test). Database-test rows 2.2.x and 2.3.x gain tests; 2.1.x and 1.3.3 when a field or limit is added; field-level rules (8.1.2, 8.2.3) when columns differ by role |
| **Adds or changes a role, or what a role may do** | V8 (authorisation); V7.4.5 (ending a user's sessions) | The role tests (SEC-5); 8.1.1 and 8.1.2 (documented rules) |
| **Shows text a user typed** in a new place, or builds a link or URL from data | V1.1, V1.2, V1.3 (encoding and sanitisation); V3.2 (content interpretation) | The hostile-text test (SEC-6.2) gains the screen; 1.2.2 when a URL is built from data |
| **Adds a screen** | V3.4 (CSP must still hold); V14.2.1 (nothing sensitive in the URL) | The CSP and token-in-URL tests (SEC-6.1, SEC-8.2) gain the screen |
| **Changes headers or hosting**: the host's configuration, the CSP, caching, redirects, the build output | V3.4, V3.5, V3.7 (browser security); V4.1 (content types); V12 (TLS); V13.4 (information leakage); V14.3.2 (anti-caching) | The served-pages tests (SEC-3), which also run against production every week (SEC-11); the HSTS and certificate check (SEC-11.4) when the host changes |
| **Adds or upgrades a dependency** | V15.1, V15.2 (components and their inventory); V13.2.4 (outbound allow-list, if it calls out) | 15.1.2 and 15.2.1 (`manual`); CSP `connect-src` and 13.2.4 if it reaches a new host |
| **Adds an external service**, or sends data somewhere new | V13.1, V13.2 (communication and backend configuration); V12.2, V12.3 (TLS); V14.1, V14.2.3 (what data leaves, and to whom); V10.3 (if it accepts our tokens) | 13.1.1 and 14.2.3; the CSP and SEC-3 |
| **Adds a secret or a workflow that reads one** | V13.3 (secret management); V13.2.2 (least privilege) | 13.3.1, 13.3.2 and 13.2.2; the threat model too |
| **Stores a new kind of personal data**, or keeps data on the device | V14 (data protection); V11 (cryptography, if anything is encrypted or hashed) | 14.1.1, 14.3.3 (browser storage); the threat model too |
| **Handles files**: uploads, downloads, exports, imports | V5 (file handling); V1.5 (deserialisation) | V5 rows that were `N/A` because the app takes and serves no files become real rows |
| **Adds live updates** (a WebSocket or a realtime channel) | V4.4 (WebSocket); V8.2, V8.4 (the channel must respect tenant boundaries) | V4.4 rows that were `N/A` become real; the Data API tests gain the channel |
| **Adds costly or repeatable operations**: bulk actions, searches, anything a script could call in a loop | V2.4 (anti-automation); V15.1.3, V15.2.2 (costly functions) | 2.4.1 and 15.2.2 |
| **Adds logging, error handling or a monitoring endpoint** | V16 (logging and errors); V13.4.5 (exposed monitoring endpoints) | 16.3.x, 16.5.1; 16.1.1 (the logging inventory) |

Sections not in the map are `N/A` for {{PROJECT}} today: {{NA_SECTIONS}}. A change that would make one apply says so in its design, and the `N/A` reason in the matrix is the place to check first.

## Keeping the map true

- When a change makes a new kind of change common (a file feature, a second sign-in method), add its row here in the same pull request.
- The section numbers are ASVS 5.0.0's. When the matrix moves to a later ASVS version, this map moves with it.
