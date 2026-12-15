<!-- Template for /dev-workflow:new-project. Fill every {{…}} and delete rows that don't
     apply (for example the spec index without OpenSpec, or the database rows without a
     database); never leave a placeholder in a project's docs. -->

# {{PROJECT_NAME}} docs

Where each kind of knowledge lives. Every kind has one home; link to it rather than copying it.

| Kind of knowledge | Home | Changes when |
|---|---|---|
| What the project does today | `openspec/specs/<capability>/spec.md` (index below) | a change is archived |
| What is being planned | `openspec/changes/<name>/` | during a change |
| Why a lasting decision was made | [`adr/`](adr/README.md) | a decision is made or reversed |
| The words we use | [`glossary.md`](glossary.md) | a new term enters a spec |
| Releasing, migrations, repository settings, owner-only commands | [`maintaining.md`](maintaining.md) | the procedure or settings change |
| What went wrong and what we changed | [`postmortems/`](postmortems/) | after an incident |
| Threats, risks, privacy and their mitigations | [`threat-model.md`](threat-model.md) | a boundary, service, sign-in method, secret or kind of personal data is added, or a finding is fixed |
| How to work in this repository (every session) | `CLAUDE.md` | rarely |
| Rules for certain files (load when a matching file is read or edited) | `.claude/rules/<topic>.md` | the rule changes |
| Backlog and ideas | GitHub issues | continuously |

## Planning flow

- **Backlog:** GitHub issues.
- **Needs an OpenSpec change** (explore, propose, approve, apply, archive): new or changed behaviour, schema or access rules, a new dependency or external service, anything touching sign-in, permissions or secrets.
- **Needs only a PR:** a bug fix that restores the specified behaviour, copy and styling tweaks, docs, dependency bumps from Dependabot.
- A change that makes a lasting decision links an existing ADR or adds one, from its `design.md`.
- A change that alters behaviour, a procedure or a convention updates the matching doc here in the same PR.

## Spec index

One row per capability. A change that adds a capability adds its row when it is archived, replacing the "None yet" row.

| Capability | ID prefix | Purpose |
|---|---|---|
| None yet | | |
