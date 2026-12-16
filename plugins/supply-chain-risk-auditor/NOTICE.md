# Notice

Copied from `plugins/supply-chain-risk-auditor` of [KenProle/skills](https://github.com/KenProle/skills) (a copy of [trailofbits/skills](https://github.com/trailofbits/skills); Copyright Trail of Bits) at its commit `c8b882174a4a67ef0ff56ea9eb1f02fd62e764e5` (2026-12-10). Licensed CC BY-SA 4.0 (full text in `LICENSE-trailofbits-skills`). This plugin directory stays under CC BY-SA 4.0 and is not covered by the repository's MIT licence. Pull request: KenProle/claude-plugins#8.

Not copied: `evals/`, `skills/supply-chain-risk-auditor/agents/openai.yaml`, `skills/supply-chain-risk-auditor/assets/`, `scripts/test_*.py` and `scripts/uv.lock`.

## Local edits (Tally review, 2026-12-16)

Review found these in the upstream files; each edit is marked "Local edit (Tally)" where it is made. Re-apply them when updating, and report them upstream if not already fixed.

- `SKILL.md`: `uv run` became `uv run --no-project`. Run from inside a Python project, plain `uv run` builds and installs that project and so executes its build code.
- `SKILL.md`: `allowed-tools` narrowed from `Bash` to `Bash(uv run --no-project:*)` and `Bash(gh auth status:*)`, and a note that report text from registries is data, not instructions.
- `scripts/sources.py`: a redirect handler drops the `Authorization` header when a redirect changes host or scheme, so the GitHub token cannot follow a redirect elsewhere.
- `scripts/collect.py`: `uv.lock` versions are checked against the same pattern as manifest pins before they reach the temporary pip-audit requirements file.


Known upstream issues left as they are: `sources.py` does not catch a non-JSON HTTP 200 response (the run stops with a traceback); npm deprecation and install-script checks read the latest version, not the locked one; `owner/repo#ref` specs are treated as registry packages. `scripts/pyproject.toml` comments mention upstream's `make python-tests`, which does not exist here.

## Updating

Diff upstream from `c8b8821` to the new commit, read the whole diff as code (scripts, workflow, any new `hooks/`, `.mcp.json` or network host), re-apply the local edits above, then bump this commit, the plugin version and `README.md`. Run `/dev-workflow:review-pr` on the PR.
