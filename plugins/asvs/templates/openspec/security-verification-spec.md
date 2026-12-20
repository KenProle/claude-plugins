<!-- Template from the asvs plugin: the security-verification capability as an OpenSpec delta (every
     requirement ADDED), extracted from the project the plugin came from. Copy it into the change that adds
     the harness, then fill every TODO(asvs): name this project's tenants, roles and services in place of
     the example's households, and drop requirements for parts the project does not have (for example
     SEC-4 and SEC-5 without a Data API, SEC-8 without OAuth). Delete this comment. -->

<!-- TODO(asvs): replace the worked example's words (household, The Parkers, Ann, Cal, Dee, Eve) with this project's. -->

## ADDED Requirements

### Requirement: SEC-1 Every ASVS Level 1 and 2 requirement has a recorded status
The repository SHALL keep `docs/security/asvs.md`, listing every OWASP ASVS 5.0.0 Level 1 and Level 2 requirement by id with a status of `automated`, `automated-local`, `pgTAP`, `unit`, `manual`, `N/A` or `gap`, and the proof for that status: a test, a concrete manual check, a reason it does not apply, or an open issue.

#### Scenario: SEC-1.1 No requirement is missing
- **WHEN** the coverage check compares the matrix with the list of ASVS 5.0.0 requirement ids and levels kept beside it
- **THEN** every Level 1 and Level 2 requirement id appears exactly once, and no Level 3 or unknown id appears

#### Scenario: SEC-1.2 Every status has its proof
- **WHEN** the coverage check reads each row
- **THEN** an `N/A` row has a reason, a `manual` row names what to check, a `gap` row links an issue, and a `pgTAP` or `unit` row names a test file that exists

### Requirement: SEC-2 Automated rows and tests match
Every matrix row marked `automated` or `automated-local` SHALL have at least one security test tagged with its ASVS id, in the suite that runs on pull requests or in the weekly production run (SEC-11), and every ASVS tag on a test SHALL name a row with one of those statuses. The suite SHALL contain no skipped, expected-to-fail or placeholder tests.

#### Scenario: SEC-2.1 Untested automated row fails
- **GIVEN** row `3.4.1` is marked `automated`
- **WHEN** no test carries `@asvs-3.4.1`
- **THEN** the coverage check fails and names `3.4.1`

#### Scenario: SEC-2.2 Stray tag fails
- **GIVEN** row `6.2.1` is marked `N/A`
- **WHEN** a test carries `@asvs-6.2.1`
- **THEN** the coverage check fails and names the test and `6.2.1`

#### Scenario: SEC-2.3 Skipped test fails
- **WHEN** a test in the security suite is marked skip, fail or fixme
- **THEN** the coverage check fails and names the test

### Requirement: SEC-3 Served pages carry the production headers and expose nothing extra
Every response from the app SHALL carry the headers in `vercel.json`, and the site SHALL NOT serve source maps, version-control or environment files, or directory listings, SHALL refuse `TRACE`, and SHALL NOT announce server or framework versions. The checks run against the local server that applies `vercel.json` on pull requests, and against production in the weekly run (SEC-11).

#### Scenario: SEC-3.1 Headers on every response type
- **WHEN** the suite requests `/`, a hashed script, the stylesheet, `manifest.webmanifest` and a path that does not exist
- **THEN** each response carries the Content-Security-Policy, `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options` and `Permissions-Policy` from `vercel.json`, and a Content-Type that matches it (a script may be `text/javascript` or `application/javascript`)

#### Scenario: SEC-3.2 Tested policy is production's policy
- **WHEN** the suite reads the Content-Security-Policy the local server sends
- **THEN** it equals the policy in `vercel.json` except for the Supabase host in `connect-src`

#### Scenario: SEC-3.3 Nothing extra is served
- **WHEN** the suite requests `/.git/config`, `/.env`, `/.env.local`, a `.map` file for each script, and `/assets/`
- **THEN** none returns the file or a listing, and no response carries a server or framework version header

#### Scenario: SEC-3.4 TRACE is refused
- **WHEN** the suite sends `TRACE /`
- **THEN** the response is not a 2xx and does not echo the request

### Requirement: SEC-4 The Data API gives strangers nothing
Through PostgREST and every RPC in the exposed schemas, a caller with only the publishable key, a signed-in user in another household, and a signed-in user with no household SHALL get no row of another household and SHALL change nothing in it. Only `applied_migrations` MAY run for an anonymous caller (the example's migration-version check). The suite SHALL compare the exposed objects with the list its tests cover, and SHALL check anonymous reads against production too (SEC-11).

#### Scenario: SEC-4.1 Anonymous caller reads nothing
- **WHEN** a request with only the publishable key selects from each exposed table and view, and calls each exposed function with arguments of the right types
- **THEN** every select returns no rows or is refused, every GraphQL request is answered as not enabled, and every function call is refused for lack of permission except `applied_migrations`, which returns only migration version strings

#### Scenario: SEC-4.2 Outsider reads nothing of another household
- **GIVEN** Dee is admin of The Lees and Eve has no household
- **WHEN** each selects The Parkers' purchases, categories, budget amounts, cards, members and invitations by their ids, through PostgREST
- **THEN** each gets no rows

#### Scenario: SEC-4.3 Outsider changes nothing in another household
- **WHEN** Dee tries to insert a $42.50 purchase into The Parkers' Dining Out, update The Parkers' Clothes budget, delete a Parker purchase, and call each household RPC with The Parkers' ids
- **THEN** each is refused or affects no row, and The Parkers' data is unchanged

#### Scenario: SEC-4.4 New table or function needs a test
- **GIVEN** a migration adds a table or function to an exposed schema
- **WHEN** the suite runs and that table or function has no entry in the suite's list of covered objects
- **THEN** the suite fails and names it, an entry in the list with no object behind it fails the same way, and so does a covered function whose placeholder arguments in the list do not match its parameters

#### Scenario: SEC-4.5 Anonymous visitor reads nothing, by reads alone
- **WHEN** a visitor with only the publishable key sends GET requests for PostgREST's OpenAPI document, each covered table, each covered function with placeholder arguments, and a GraphQL introspection query
- **THEN** the document, if served, lists only `applied_migrations`; each table read is refused or empty; each function call is refused for lack of permission except `applied_migrations`, which returns only migration version strings; and GraphQL shows no table

### Requirement: SEC-5 Roles and column grants hold at the Data API
Through the Data API, a household member SHALL be refused the operations the household spec reserves for admins, and no signed-in user SHALL be able to set columns the database fills in itself.

#### Scenario: SEC-5.1 Member cannot do admin operations
- **GIVEN** Cal is a member of The Parkers
- **WHEN** Cal tries to rename the household, invite someone, revoke an invitation, change a budget, add a category and remove Ben
- **THEN** each is refused and nothing changes

#### Scenario: SEC-5.2 Protected columns cannot be set
- **WHEN** Ann inserts a purchase with `created_by` set to Ben's id and `household_id` set to The Lees, and sets `is_buffer` on a new category
- **THEN** each is refused or the stored values are the ones the database sets

### Requirement: SEC-6 The browser runs only the app's own code
Every screen SHALL open with no Content-Security-Policy violation, and text that household members enter SHALL be shown as text, never run or parsed as markup.

#### Scenario: SEC-6.1 No CSP violation on any screen
- **GIVEN** Ann is signed in on the local stack
- **WHEN** the suite opens the dashboard, the purchase form, the purchase list, categories and budgets, cards and members
- **THEN** the browser reports no Content-Security-Policy violation

#### Scenario: SEC-6.2 Hostile text renders as text
- **GIVEN** a purchase with store `<img src=x onerror=alert(1)>` and note `<script>alert(1)</script>`, and a category named `"><svg onload=alert(1)>`
- **WHEN** Ann opens the dashboard, the purchase list and the categories screen
- **THEN** the exact strings are visible as text, no dialog opens, and no element from the payload exists in the page

### Requirement: SEC-7 Signing out ends the session on the device
After a household member signs out, the device SHALL hold no session or remembered membership, and the session's refresh token SHALL be refused by Supabase Auth. The sign-out tests SHALL use a session they create themselves, so no other test's session is ended.

#### Scenario: SEC-7.1 Nothing remains in the browser
- **GIVEN** Fay, a member of The Parkers used only by these tests, signs in at the start of the test
- **WHEN** Fay signs out
- **THEN** browser storage holds no Supabase session and no `example.membership` entry, and reloading shows the sign-in screen

#### Scenario: SEC-7.2 Old refresh token is refused
- **GIVEN** the suite saved Fay's refresh token before signing out
- **WHEN** it asks Supabase Auth for a new session with that token
- **THEN** Auth refuses it

### Requirement: SEC-8 Sign-in uses PKCE and keeps tokens out of URLs
Starting Google sign-in SHALL send a PKCE code challenge with method `S256` (in any letter case), and no access or refresh token SHALL appear in a URL the app navigates to.

#### Scenario: SEC-8.1 Sign-in starts with PKCE
- **WHEN** a visitor taps Sign in with Google and the suite captures the request to Supabase Auth's authorize endpoint without following it to Google
- **THEN** the request carries a `code_challenge` and `code_challenge_method` of `S256` in any letter case (never `plain`), and no token

#### Scenario: SEC-8.2 No token in any URL
- **GIVEN** Ann's session on the local stack
- **WHEN** the suite opens every screen and records each URL the page navigates to
- **THEN** no URL contains an access token, a refresh token or `access_token=`

### Requirement: SEC-9 Only the publishable key reaches the browser
The built bundle SHALL contain no `service_role` key, secret key or private key; the only Supabase key in it SHALL be the publishable key.

#### Scenario: SEC-9.1 No secret in the bundle
- **WHEN** the suite scans every file in the suite's build in `dist-security/`
- **THEN** it finds no `service_role` JWT, no `sb_secret_` key and no private key block

### Requirement: SEC-10 The suite runs on every pull request and never writes outside the local stack
CI SHALL run the suite and the coverage check in a job named `Security tests` on every pull request and push to `main`. Anything that writes SHALL refuse to run unless the Supabase URL is the local stack. Tests that only read and need no signed-in user SHALL carry `@prod-safe`, and a guard, proved against a real browser, SHALL fail any such test that writes, adds a credential or routes requests itself.

#### Scenario: SEC-10.1 Pull request runs the suite
- **WHEN** a pull request is opened or updated
- **THEN** the `Security tests` job starts the local stack, builds and serves the app, runs the suite and the coverage check, and fails if either fails

#### Scenario: SEC-10.2 Setup refuses a remote database
- **WHEN** the suite's global setup runs with a Supabase URL whose host is not `127.0.0.1` or `localhost`
- **THEN** it stops before creating any user or row, and says why

#### Scenario: SEC-10.3 Read-only selection
- **WHEN** a test tagged `@prod-safe` sends, through the suite's fixtures or helpers (`request`, `page`, `context`, `route.fetch()`, global `fetch`, `distFile`), a request with a method other than GET, HEAD, OPTIONS or TRACE, or with a credential other than the publishable key in `Authorization`, in `apikey` or in an `apikey` query parameter, or with a session token in the URL query, or reads a local file
- **THEN** the guard refuses the request before it is sent, fails that test, and names the request

#### Scenario: SEC-10.4 No credential through context options
- **WHEN** a test tagged `@prod-safe` sets `extraHTTPHeaders`, `httpCredentials`, `storageState`, client certificates or `ignoreHTTPSErrors`, in the test options or when it makes a browser or request context through Playwright's API, or later calls `setExtraHTTPHeaders`, `setHTTPCredentials` or `addCookies`
- **THEN** the guard refuses before any context with those options is made or changed, and fails the test naming the option or call; a context made below that API, through Playwright's private protocol objects, that is still open when the test ends also fails the test

#### Scenario: SEC-10.5 No routing around the guard
- **WHEN** a test tagged `@prod-safe` calls `route`, `unroute`, `unrouteAll`, `routeFromHAR` or `routeWebSocket` on a page or context, opens a CDP session, or launches or connects another browser, or, in the production run, registers a `beforeAll` or `afterAll` hook or a worker-scoped fixture
- **THEN** the call is refused and the test fails naming it, any WebSocket a page opens is closed before it reaches a server, a hook in the production run throws when it is registered, and the coverage check fails naming the hook or fixture in a file that run loads

### Requirement: SEC-11 A weekly read-only run checks production
A scheduled workflow SHALL run, every week and on demand, the `@prod-safe` tests and the checks only production can answer against production, in a process that holds only the production app's address, the Supabase URL and the publishable key. A failure SHALL open an issue, or add to the open one, naming the failed tests and their ASVS ids. The run SHALL write nothing anywhere and SHALL use no GitHub environment or secret. The checks SHALL run only while the repository is private, and for a pull request only when it comes from a branch of the repository itself.

#### Scenario: SEC-11.1 Only public values and only @prod-safe tests
- **GIVEN** the production app at `https://app.example.test`
- **WHEN** the weekly run starts
- **THEN** it reads the one Supabase project URL and the one publishable key from the scripts the app's `index.html` loads, starts Playwright with those, the app's address and nothing else of its environment but paths and the browser, and loads only `@prod-safe` tests; a test without the tag refuses to start

#### Scenario: SEC-11.2 A secret in the environment stops the run
- **GIVEN** the environment holds `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_DB_URL`, an `sb_secret_` key, a JWT whose role is not `anon`, or a database URL with a password
- **WHEN** the production run, its Playwright config or any of its tests starts
- **THEN** it stops before sending any request and names the variable, never its value

#### Scenario: SEC-11.3 A failure opens or updates an issue
- **GIVEN** the scheduled run's HSTS check fails
- **WHEN** the run ends
- **THEN** an issue "Weekly production security check failed" is opened, or the open one that the workflow itself opened gets a comment (an issue of the same title opened by anyone else is ignored), naming `SEC-11.4` with ASVS `3.4.1` and `12.2.2` and linking the run, with no error text or response body from production; a later passing run comments that it recovered

#### Scenario: SEC-11.4 Production answers only over trusted https, with HSTS
- **WHEN** the run requests `/`, `manifest.webmanifest` and a missing page over https, the Supabase API over https, and `/` over plain http without following redirects
- **THEN** each https response has a publicly trusted certificate and the app's carry Strict-Transport-Security with a max-age of at least 31536000 seconds and `includeSubDomains`, and plain http answers with a redirect to the same host over https

#### Scenario: SEC-11.5 The bundle production serves holds no secret
- **WHEN** the run reads `index.html`, every script and stylesheet it loads, and the manifest from production
- **THEN** none holds a JWT with a role other than `anon`, an `sb_secret_` key or a private key block, and the scripts hold the publishable key the run uses

#### Scenario: SEC-11.6 No run where its results would be public
- **GIVEN** the repository is public or internal, or a pull request comes from a fork
- **WHEN** the workflow starts
- **THEN** the production checks do not run, a public repository's run says why in a warning, and no issue is opened

#### Scenario: SEC-11.7 Settings that change which certificates are trusted stop the run
- **GIVEN** the environment sets `NODE_EXTRA_CA_CERTS`, `NODE_TLS_REJECT_UNAUTHORIZED=0`, `NODE_USE_SYSTEM_CA`, `OPENSSL_CONF`, `SSL_CERT_FILE`, `SSL_CERT_DIR`, or `NODE_OPTIONS` with `--use-system-ca`, `--use-openssl-ca` or another OpenSSL configuration
- **WHEN** the production run starts
- **THEN** it stops before reading production's bundle and names the setting
