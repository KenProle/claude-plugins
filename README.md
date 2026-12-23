# claude-plugins

Ken Prole's Claude Code plugin marketplace (`kenprole-plugins`) and personal working rules, kept in one place so new projects and machines can reuse them.

| Plugin | What it does | Source |
|---|---|---|
| `dev-workflow` | `/dev-workflow:review-pr <N>` reviews a pull request with `/code-review`, `/security-review` and `/sec-context:review` in fresh agents and records the findings on the PR. `/dev-workflow:new-project` sets up a repository with the PR-and-review workflow, dependency policy, OpenSpec, a `docs/` tree with decision records (ADRs), a glossary and a maintaining guide, additive-only database migrations applied on merge, a PR template, these plugins and Anthropic's `security-guidance`, a daily vulnerability check, weekly Dependabot updates of libraries and GitHub Actions (with a cooldown and remediation time frames), a Claude Security scan that gates risky pull requests (a CI check run with a subscription token, from Tally's gate), GitHub merge settings, a first threat model (with [Grim Prompter](https://github.com/KenProle/grim-prompter)) ASVS security verification (with `asvs`), a periodic [ADAPT](https://github.com/KenProle/adapt) scan of the running app, and a post-edit hook that checks each file Claude edits (encoding, conflict markers, literal `\n` escapes, JSON, and the project's own fast linter) and reports problems back to the session, adapted to its stack. Where a project has an ASVS matrix, `review-pr` also runs `/asvs:check-change`. | [`plugins/dev-workflow`](plugins/dev-workflow) |
| `agent-skills-subset` | Fourteen engineering skills adapted from [addyosmani/agent-skills](https://github.com/addyosmani/agent-skills) (MIT, pinned to commit `57d90c8`): reproduce-first debugging, test-first bug fixes, source-driven and doubt-driven development, incremental implementation, interview-me, accessibility, frontend UI, shipping and launch, schema migrations, observability, browser testing, performance and a quality floor guard. Skills only: no hooks, commands, agents, scripts or MCP servers. | [`plugins/agent-skills-subset`](plugins/agent-skills-subset) |
| `supply-chain-risk-auditor` | Dependency supply-chain audit for npm, PyPI and Go, copied from Trail of Bits (CC BY-SA 4.0, pinned to commit `c8b8821`): lockfile-wide advisories, abandoned upstreams, publisher concentration, install scripts. Bundled stdlib Python scripts call public registries; no hooks. | [`plugins/supply-chain-risk-auditor`](plugins/supply-chain-risk-auditor) |
| `insecure-defaults` | Audit for insecure default configuration (fallback secrets, default credentials, fail-open switches, permissive access), copied from Trail of Bits (CC BY-SA 4.0, pinned to commit `c8b8821`). A `/insecure-defaults:audit` command runs a parallel agent workflow; no scripts or hooks. | [`plugins/insecure-defaults`](plugins/insecure-defaults) |
| `asvs` | OWASP ASVS 5.0 for a project: `/asvs:scope` writes the matrix (every requirement automated, manual, N/A or gap), `/asvs:harness` generates a deterministic Playwright security suite with a coverage check and a weekly read-only production run (complete template for Vite + Supabase + Vercel), `/asvs:check-change` maps a PR or design to the matrix rows it changes. Extracted from Tally's suite. | [`plugins/asvs`](plugins/asvs) |
| `sec-context` | Security review and secure-coding guidance against the sec-context AI code security anti-patterns. | [KenProle/sec-context](https://github.com/KenProle/sec-context) |
| `trim-reaper` | Dependency-reduction passes that preserve behavior, security and compatibility. | [KenProle/trim-reaper](https://github.com/KenProle/trim-reaper) |

## Use in a project

Add to the project's `.claude/settings.json` (or run `/dev-workflow:new-project`, which does it for you):

```json
{
  "extraKnownMarketplaces": {
    "kenprole-plugins": { "source": { "source": "github", "repo": "KenProle/claude-plugins" } },
    "claude-plugins-official": { "source": { "source": "github", "repo": "anthropics/claude-plugins-official" } }
  },
  "enabledPlugins": {
    "dev-workflow@kenprole-plugins": true,
    "sec-context@kenprole-plugins": true,
    "security-guidance@claude-plugins-official": true
  }
}
```

Or install for yourself everywhere:

```bash
claude plugin marketplace add KenProle/claude-plugins
claude plugin install dev-workflow@kenprole-plugins
claude plugin install sec-context@kenprole-plugins
claude plugin marketplace add anthropics/claude-plugins-official
claude plugin install security-guidance@claude-plugins-official
```

[`security-guidance`](https://code.claude.com/docs/en/security-guidance) is Anthropic's plugin, not part of this marketplace: it checks code for security issues while Claude writes it (each edit, each turn, each commit; the turn and commit reviews run on Opus and use your usage). It needs Python 3.10 or later with `pip`.

`user/CLAUDE.md` expects `sec-context` (its review and guide skills), so install both.

## Personal rules

[`user/CLAUDE.md`](user/CLAUDE.md) holds working rules that apply to every project on my machine. It is loaded through an import in `~/.claude/CLAUDE.md`:

```
@C:/Work/Code/claude-plugins/user/CLAUDE.md
```

Rules a project's other contributors must follow go in that project's own CLAUDE.md instead; `new-project` copies them from [`templates/claude-md-sections.md`](plugins/dev-workflow/skills/new-project/templates/claude-md-sections.md) and marks the copy with the template version and date. CLAUDE.md keeps only what every session needs; rules for certain files go in path-scoped `.claude/rules/` files (templates in `templates/rules/`). new-project's other templates (the `docs/` tree, the PR template and the OpenSpec config) are in the same [`templates/`](plugins/dev-workflow/skills/new-project/templates) folder.

## License

MIT. `agent-skills-subset` contains adapted MIT-licensed work by Addy Osmani; its notice and licence are in `plugins/agent-skills-subset/`. `supply-chain-risk-auditor` and `insecure-defaults` are copied from Trail of Bits and stay under CC BY-SA 4.0 (see each folder's `NOTICE.md`). `asvs` vendors OWASP's ASVS 5.0.0 requirement list in `plugins/asvs/data/asvs-5.0.0/`, which stays under CC BY-SA 4.0; the rest of that plugin is MIT. `sec-context` and `trim-reaper` are separate repositories with their own licenses.
