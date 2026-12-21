<!-- Template for /dev-workflow:new-project's `scan` step. Copy to docs/security/adapt.md
     (or SECURITY_SCAN.md at the root without the docs step), fill every {{…}}, and delete
     rows and sentences that don't apply; never leave a placeholder in a project's docs.
     Generalised from Tally's runbook after its first run (2026-12-21). -->

# Scanning {{PROJECT_NAME}} with ADAPT

[ADAPT](https://github.com/KenProle/adapt) drives OWASP ZAP, nmap, testssl.sh and wig through OWASP Testing Guide checks. This page says how to point it at {{PROJECT_NAME}} without touching live data, what its findings mean for this app, and how often to run it.

{{With the asvs step: It adds to the ASVS security suite, it does not replace it. The suite checks headers and access control on every pull request; ADAPT is a second, independent look: ZAP's passive and active rules over the served app, and a TLS scan of the hosts.}}

## Rules

- **Never run the active scan, the spider or a login test against production.** They send thousands of requests and write data: against a hosted backend that can trip rate limits, fill tables with junk or get the account flagged. The only scan target is the local one below; no hosted address, previews included (a preview often shares production's backend, and every hosted address sits on the provider's shared servers).
- **Production gets read-only checks only:** response headers and the TLS protocols and ciphers (below). They write nothing, but the TLS check still opens dozens of connections per host.
- **Results stay out of the repository.** ADAPT writes JSON or XML to its own `output/` folder, outside this repo; findings and URLs in it can describe weaknesses. Record only a short, redacted summary in the run log at the end of this page.
- **Unfixed findings stay private.** {{Private repository: file each real finding as an issue, once the owner agrees, and close or move every finding issue before the repository's visibility changes. | Public or internal repository: report each real finding as a private draft GitHub security advisory, once the owner agrees, never an issue, and record only a count in the run log until it is fixed. Only the owner publishes the advisory or requests a CVE, after the fix.}}

## Setup (once)

ADAPT is Linux only. On Windows it runs in Ubuntu under WSL2, and the local target runs in the same WSL2 distribution, so ADAPT reaches it on `127.0.0.1` (with WSL2's default NAT networking, WSL cannot reach a server bound to Windows' `127.0.0.1`).

1. Make `docker` work inside WSL{{, for the local backend}}: either a Docker engine installed in WSL itself, or Docker Desktop with **Settings > Resources > WSL integration** turned on for the distribution.
2. In WSL: clone ADAPT and check out the pinned commit, `{{ADAPT_COMMIT}}` (`git clone https://github.com/KenProle/adapt && git -C adapt checkout {{ADAPT_COMMIT}}`). Before moving the pin to a newer commit, read the diff since the old one of `install.sh` and of everything it runs or downloads, and check that those downloads are pinned and verified. Then run its `./install.sh` (Python, Java, ZAP, testssl.sh, nmap). It uses `sudo` for packages and for ZAP in `/opt`, so the owner runs it in a WSL terminal and types the password; an agent can't.
3. In WSL: clone {{PROJECT_NAME}} into the Linux file system (not under `/mnt/c`, which is slow) and install its dependencies ({{INSTALL_COMMAND}}). If the runtime is missing and there is no `sudo`, install the version the project pins (its CI or version file, never one from memory) into the home folder from the official release, checked against the published checksums.

## Run the local target

{{How to start a disposable local backend, for example `npx supabase start`, and how to reset it afterwards.}}

```sh
{{SCAN_TARGET_COMMAND}}
```

{{SCAN_TARGET_COMMAND}} builds the app against the local backend (and refuses a backend address whose parsed hostname is not exactly `127.0.0.1`, `::1` or `localhost`) and serves it on `http://127.0.0.1:{{PORT}}` with the same response headers production sends. {{When production's headers come from hosting config such as vercel.json or netlify.toml: a dev server or `vite preview` doesn't send them, so a small script serves the build with those headers: bound to 127.0.0.1, GET and HEAD only, no directory listing, no SPA fallback, and each request path mapped to a regular file inside the build folder (decoded, NUL and backslashes refused, resolved with realpath and compared against the folder's real path plus a trailing separator, symlinks included).}}

## Configure ADAPT

In ADAPT's `adapt.config`:

- `target` and `context`: `http://127.0.0.1:{{PORT}}/`.
- `zap_port`: any free local port that is not the target's or the local backend's.
- `nmap_script_ports`: `{{PORT}}`. Its default is 80, which would probe whatever else listens on the PC's port 80.
- `auth_module`: {{none, when the app has no username and password login (OAuth only), so ADAPT's stock module cannot sign in and it turns off the tests that need a session; it still logs a harmless "Authentication failed" line. Otherwise a module that signs in a test user created only on the local backend.}}

Then run `python3 adapt.py` from the ADAPT folder.

**What the scan reaches:** ZAP's standard spider does not run JavaScript. For a single-page app it finds only `index.html` and the built assets, not the screens or their API calls, so the scan checks the served files, the headers and the HTTP methods. Reaching the screens needs ZAP's Ajax Spider or seeded routes, plus a session.

## Reading the results

| ADAPT area | What it means for {{PROJECT_NAME}} |
|---|---|
| Security headers, CSP, `X-Frame-Options`, `nosniff` | Real. Compare with {{where the headers are set}}. A missing HSTS on an `http://` local target is expected; check it on production. |
| HTTP methods | Real: only the methods the app serves should succeed. |
| Error pages, stack traces, version disclosure | Real. |
| ZAP passive findings on the bundle (comments, libraries, cache headers) | Real, but check each against the build before filing it; "Suspicious Comments" often matches words in UI strings. |
| TLS (testssl.sh) | Not meaningful on an `http://` local target. Run it against the production hosts instead (below). |
| Default credentials, lockout, account enumeration, password policy | {{Real with a password login; not applicable when sign-in is OAuth only.}} |
| Directory traversal, file inclusion | Real for the local server script (its path checks); the hosting provider serves production. |
| Cookie attributes | {{Real with cookie sessions; not applicable when the session is a token in browser storage.}} |
| Access control in the backend (row-level security, API authorisation) | Not covered by ADAPT's static-site scan. {{The project's own access tests cover it.}} |

Handle each real finding as the Rules say (an issue in a private repository, a private advisory in a public one). List what turned out to be noise under this table, so the next run is quicker to read.

## Read-only production checks

These write nothing to production:

```sh
curl -sI {{PRODUCTION_URL}}
testssl.sh --quiet -p -E {{each production host: the app's, and the backend's API host}}
```

`curl -sI` shows the live headers (compare with the source of truth above; HSTS should be present). `testssl.sh -p -E` checks only the protocols and the cipher suites each protocol offers (ASVS 12.1.1: only TLS 1.2 and 1.3; 12.1.2: recommended suites). It still makes dozens of TLS connections per host, so run it at the cadence below, not in a loop.

Do not run testssl.sh without `-p -E`: its default run adds client simulations and vulnerability probes, hundreds of connections, some deliberately malformed, against the hosting providers' shared servers. Run nothing else from ADAPT against production. A heavier scan of a hosted address is outside this runbook; only the owner decides on one, after reading the hosting providers' policies.

## How often

- **Full ADAPT scan of the local target:** monthly, and before a release that changes sign-in, access control, the security headers or the CSP. Run it by hand; move it into CI only once manual runs have proved useful.
- **Read-only production checks:** monthly with the full scan{{, and after a change of hosting or domain}}.
- **After ADAPT's pinned ZAP or testssl.sh versions change:** one fresh run.

## Run log

| Date | Target | ADAPT / ZAP | Findings | Outcome |
|---|---|---|---|---|
| | | | | |
