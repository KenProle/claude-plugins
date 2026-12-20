# Notice

## Licences

- `data/asvs-5.0.0/` is OWASP's ASVS 5.0.0 requirement list, copied unmodified, under CC BY-SA 4.0 (see its `NOTICE.md` and `LICENSE.md`). It is the only place the standard's text appears in this plugin.
- Everything else in this plugin is MIT, like the rest of the repository. That includes `labels/asvs-5.0.0-labels.json`, short labels for each Level 1 and 2 requirement written in our own words (not the standard's text), and the templates.

Projects that use the plugin copy the labels and templates, not the requirement text. A generated matrix does keep OWASP's chapter and section titles as its headings (for example "V1.2 Injection Prevention"), its requirement ids and links to the standard, and its header credits OWASP and names CC BY-SA 4.0; the labels, statuses and proofs are the project's own. A project that copies more than that (requirement text, the flat JSON) takes on CC BY-SA 4.0 for what it copies.

## Where the templates come from

The templates and labels were extracted on 2026-12-20 from Ken Prole's Tally app (`kenprole/tally`, private), from its ASVS matrix and security suite at commit `a8670d6` (PRs 156, 157, 159 and 160, ADRs 0017 and 0018). Ken wrote that work with Claude Code and relicenses the extracted parts here under MIT. Changes from Tally's files: the `TALLY_*` environment variables are renamed (`SECURITY_TARGET`, `SECURITY_APP_URL`, `PRODUCTION_URL`), Tally's issue and ADR references are removed from comments, `TODO(asvs)` markers mark every project-specific value (Tally's made-up household data is left as the worked example), the coverage check has a configurable target level and fails on a leftover marker, and Tally's production address and project ref are replaced with made-up ones.

## Keeping it in step with Tally

Tally is the first user. When its harness changes in a way other projects should get (a guard hardening, a new check), port the change here and bump the plugin version; when the plugin's templates change, Tally can take them back file by file (diff with the renames above reversed).
