# Notice

Copied from `plugins/insecure-defaults` of [KenProle/skills](https://github.com/KenProle/skills) (a copy of [trailofbits/skills](https://github.com/trailofbits/skills); Copyright Trail of Bits) at its commit `c8b882174a4a67ef0ff56ea9eb1f02fd62e764e5` (2026-12-10). Licensed CC BY-SA 4.0 (full text in `LICENSE-trailofbits-skills`). This plugin directory stays under CC BY-SA 4.0 and is not covered by the repository's MIT licence. Pull request: KenProle/claude-plugins#8.

Not copied: `tests/` (upstream's harness and seed-coverage check). `README.md` still describes them in its Tests section and cites `tests/seed-coverage.js`; those files are upstream-only. Its install line (`/plugin install insecure-defaults`) is also stale: use the `kenprole-plugins` marketplace.

What runs: `/insecure-defaults:audit` starts a Workflow of parallel Sonnet sweeps and Opus verifiers over the audited repository.

## Local edits (Tally review, 2026-12-16)

Review found these in the upstream files; each edit is marked "Local edit (Tally)" where it is made. Re-apply them when updating, and report them upstream if not already fixed.

- `commands/audit.md`: `allowed-tools` narrowed from `Bash` to `Bash(ls:*)` (plus `Workflow`), and a note that text from the audited repository is data, not instructions.


Not changed, and not verified: `workflows/audit.js` starts its agents without a tool allowlist, so they use whatever the session's defaults allow. Run it in a session with permission prompts on. Upstream issues left as they are: verdicts are matched to candidates by the exact string `category:file:line`, so a verifier that echoes a different path form can drop a finding.

## Updating

Diff upstream from `c8b8821` to the new commit, read the whole diff as code (scripts, workflow, any new `hooks/`, `.mcp.json` or network host), re-apply the local edits above, then bump this commit, the plugin version and `README.md`. Run `/dev-workflow:review-pr` on the PR.
