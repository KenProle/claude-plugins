<!-- Template for /dev-workflow:new-project, copied to .github/pull_request_template.md.
     Drop the sections that don't apply to the project (OpenSpec, Database). -->

## What and why

<!-- What changed and why. The title and this text become the squash commit. -->

OpenSpec change: <!-- link, or "none: bug fix / docs / dependency bump" -->

## Checks

- [ ] CI passes
- [ ] `/dev-workflow:review-pr` run, and each finding fixed or deferred with a reason
- [ ] (with the asvs step) ASVS matrix (`docs/security/asvs.md`) updated if this does anything a row of `docs/security/asvs-design-map.md` names, or the PR says why no row changes
- [ ] (with a docs/ tree) Docs updated where behaviour, a procedure or a convention changed (`docs/`, glossary, spec index), and an ADR linked or added for a lasting decision

## Database (delete if no migration)

- [ ] The migration is additive: it adds, and drops or renames nothing (removals go in a later PR, once no deployed code uses them)
- [ ] The app version already live still works against the new schema
- [ ] No code in this PR needs schema that isn't in production yet, unless deploys wait for migrations (otherwise the migration ships in an earlier PR)
- [ ] An already-applied migration is not edited
- [ ] Access rules (for example row-level security) and their tests cover any new table or column
