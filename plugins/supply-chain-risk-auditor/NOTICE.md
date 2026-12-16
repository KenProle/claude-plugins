# Notice

Copied from [trailofbits/skills](https://github.com/trailofbits/skills) (`plugins/supply-chain-risk-auditor`) at commit `c8b882174a4a67ef0ff56ea9eb1f02fd62e764e5` (2026-12-10, via the KenProle/skills copy), licensed CC BY-SA 4.0 (full text in `LICENSE-trailofbits-skills`; Copyright Trail of Bits). This plugin directory stays under CC BY-SA 4.0 and is not covered by the repository's MIT licence. Choice and review: Tally issue and ADR for this addition.

Scripts: collect.py and render.py (Python standard library only) query public registries and advisory sources over HTTPS and run `gh auth token` and, when installed, `pip-audit`.

Not copied: `evals/`, `tests/`, `agents/openai.yaml` and `assets/` (Codex and branding files), the scripts' unit tests and `uv.lock`. Nothing else was edited.

## Updating

Diff upstream from `c8b8821` to the new commit, read the whole diff as code (scripts, workflow, any new `hooks/`, `.mcp.json` or network host), then bump this commit, the plugin version and `README.md`. Run `/dev-workflow:review-pr` on the PR.
