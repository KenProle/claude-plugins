---
paths:
  - "openspec/**"
---
<!-- Template for /dev-workflow:new-project, copied to .claude/rules/openspec.md when the project
     uses OpenSpec. Drop the docs/ lines without the docs step. Delete this comment. -->

# OpenSpec

- `openspec/specs/` holds the living specs (current behavior, per capability); `openspec/changes/<name>/` holds in-flight changes: `proposal.md`, delta `specs/`, `design.md`, `tasks.md`. Archiving a change merges its deltas into the living specs.
- `openspec/config.yaml` holds project-wide constraints and per-artifact rules that are injected into every artifact; read it before writing one.
- Use the `/opsx:explore`, `/opsx:propose`, `/opsx:apply` and `/opsx:archive` skills, or the CLI: `openspec status --change <name>`, `openspec validate --all --strict`.
- Requirements and scenarios carry stable IDs in their headers (`### Requirement: AB-3 …`, `#### Scenario: AB-3.1 …`), one prefix per capability. OpenSpec matches requirements by header text, so never renumber or reuse an ID, and a MODIFIED block keeps every existing scenario header (see the rule in `openspec/config.yaml`). Tests start their names with the scenario ID they cover.
- Capability prefixes in use: none yet. The spec index in `docs/README.md` lists them; add a row when a change adds a capability.
- A decision that outlives a change gets an ADR in `docs/adr/`, linked from the change's `design.md`.
- The CLI is pinned to OpenSpec {{OPENSPEC_VERSION}}; upgrade deliberately (install the new version, bump the pin here and in CI, then run `openspec update`).
- Enforced by: `openspec validate --all --strict` in CI.
