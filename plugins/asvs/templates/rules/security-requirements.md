# The design-time rule: canonical wording

`/asvs:scope` adds these lines to a project; `/dev-workflow:new-project`'s templates carry the same lines, marked "(with the asvs step)". Keep the two in step: change the wording here and there together.

Before adding a line, look for it: if the file already has a rule about a `## Security requirements` section or the ASVS matrix (for example because new-project added it), leave that file alone.

## CLAUDE.md (planning or decisions section)

- Security requirements are named at design time: every change has a `## Security requirements` section (in its design, or its proposal when there is no design) listing the ASVS 5.0 sections it touches and the rows of `docs/security/asvs.md` it adds or changes (lookup: `docs/security/asvs-design-map.md`). A PR that does anything a row of that map names updates those matrix rows in the same PR, or says why none change. Tests name their ASVS rows with `@asvs-<id>` tags; a gap is an issue and a `gap` row, never a skipped test.

## `.github/pull_request_template.md` (checklist)

- [ ] ASVS matrix (`docs/security/asvs.md`) updated if this does anything a row of `docs/security/asvs-design-map.md` names, or the PR says why no row changes

## `openspec/config.yaml` (with OpenSpec; merge into the existing `rules:` lists)

```yaml
rules:
  proposal:
  - >-
    If the change will have no design.md, include a "## Security requirements" section here:
    using docs/security/asvs-design-map.md, name the ASVS 5.0 sections the change touches and,
    for each, the rows of docs/security/asvs.md it adds or changes, or say in one line that it
    touches none and why. If a design.md is written later, the section moves there.
  design:
  - >-
    Include a "## Security requirements" section. Using docs/security/asvs-design-map.md, name
    the ASVS 5.0 sections the change touches and, for each, the rows of docs/security/asvs.md it
    adds or changes: a new test tagged @asvs-<id>, a status that moves, a new or changed N/A
    reason, or a new gap with its issue. A change that touches none says so in one line with
    the reason.
  tasks:
  - >-
    For each ASVS matrix row that the Security requirements section (in design.md, or in
    proposal.md when there is no design.md) says will change, include a task naming the test
    that proves it (tagged @asvs-<id> for automated rows) and the edit to docs/security/asvs.md,
    ending with the ASVS coverage check passing.
```

## `.claude/rules/openspec.md` (with OpenSpec)

- Every change has a `## Security requirements` section, in its `design.md` (or in `proposal.md` when it has no `design.md`), naming the ASVS 5.0 sections the change touches and the matrix rows (`docs/security/asvs.md`) it adds or changes, or one line saying it touches none and why. Find the sections with the lookup in `docs/security/asvs-design-map.md` (or `/asvs:check-change`); don't walk the whole matrix. `tasks.md` then has a task per changed row.
