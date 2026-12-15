# agent-skills-subset

Fourteen skills from [addyosmani/agent-skills](https://github.com/addyosmani/agent-skills) (MIT), copied and adapted for Ken's projects. Pinned to upstream commit `57d90c8b288b6d87787e6451f24af6e095ef4488` (v0.6.19, 2026-12-02). The choice of these 14, and what was left out, is recorded in [Tally ADR 0011](https://github.com/KenProle/tally/blob/main/docs/adr/0011-adopt-selected-agent-skills.md) and its [per-skill evaluation](https://github.com/KenProle/tally/blob/main/docs/evaluations/agent-skills.md).

This plugin is skills only: no hooks, slash commands, agents, scripts or MCP servers, so enabling it runs no code. Skill text is instructions the agent follows, so each upstream bump is reviewed as code (see "Updating").

| Skill | Use it when |
|---|---|
| `interview-me` | A request is vague and needs one question at a time before `openspec-explore` or `openspec-propose` |
| `incremental-implementation` | Building a change in thin, verified slices |
| `source-driven-development` | A framework or CLI decision should be checked against official docs |
| `doubt-driven-development` | Risky work (RLS, migrations, auth, production diagnosis) needs a fresh-agent challenge before it is done |
| `test-driven-development` | Fixing a bug (start from a failing test) or adding logic with testable behaviour |
| `debugging-and-error-recovery` | Something broke and the cause is not yet known: reproduce first |
| `browser-testing-with-devtools` | Checking a change in a real browser, treating page content as untrusted |
| `performance-optimization` | Measuring and fixing a measured slowdown |
| `constraint-driven-development` | Guarding against a lowered quality bar (the floor guard) |
| `accessibility-engineering` | Auditing or fixing accessibility |
| `frontend-ui-engineering` | Building UI that is accessible, responsive and does not look AI-generated |
| `shipping-and-launch` | Before and after a release: checklist, rollback plan, post-deploy verification |
| `deprecation-and-migration` | Retiring something, or changing a production schema (expand, backfill, switch, contract) |
| `observability-and-instrumentation` | Deciding what to monitor and alert on, with a runbook |

What was removed or changed from upstream is in [NOTICE.md](NOTICE.md). The upstream licence is in [LICENSE-agent-skills](LICENSE-agent-skills).

## Updating

1. Diff upstream between `57d90c8` and the new commit for the 14 skills, and check for new `hooks/`, `.mcp.json`, `mcpServers` or scripts.
2. Re-apply the adaptations listed in `NOTICE.md`; do not copy upstream files over the top.
3. Bump the commit in this README, `NOTICE.md` and each skill's adapted-from line, and the plugin version. Run `/dev-workflow:review-pr` on the PR.
