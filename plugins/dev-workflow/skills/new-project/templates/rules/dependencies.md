---
paths:
{{DEPENDENCY_RULE_PATHS}}
---
<!-- Template for /dev-workflow:new-project, copied to .claude/rules/dependencies.md.
     {{DEPENDENCY_RULE_PATHS}} is a YAML list of the manifest and lock files, .github/workflows/**,
     .github/dependabot.yml, .claude/settings.json and, with OpenSpec, "openspec/changes/**/design.md",
     each quoted, for example:  - "package.json"
     (with the vulncheck step) {{DEPENDENCY_FILES}} also says that Dependabot (.github/dependabot.yml) proposes updates for those
     ecosystems and GitHub Actions weekly, and where the procedure for handling them is (docs/maintaining.md).
     Fill every other {{…}} as in claude-md-sections.md, and delete this comment. -->

# Third-party dependencies

<!-- Synced from KenProle/claude-plugins dev-workflow {{PLUGIN_VERSION}} template on {{DATE}}. -->


This is the project's one dependency policy{{OPENSPEC_POLICY_POINTER}}. A short summary is in `CLAUDE.md`, because the policy applies while planning, before any of these files are touched. It also applies to the other third-party pieces the build uses: {{OTHER_THIRD_PARTY}}.

Where dependencies are declared, and how they are pinned: {{DEPENDENCY_FILES}}.

The plugin marketplaces in `.claude/settings.json` are deliberately unpinned: `kenprole-plugins` is the owner's own repository, and `claude-plugins-official` is Anthropic's, enabled for `security-guidance` only so its fixes arrive without a manual bump. Enable nothing else from `claude-plugins-official` without the same review, and pin both to a reviewed `ref` if outside contributors join.

- Minimize third-party dependencies to reduce ongoing updates and maintenance. Prefer {{STDLIB}}, platform APIs, or what the project already has when they meet the requirements.
- Add a library only when its benefits justify its ongoing maintenance, security and upgrade costs, and record that justification ({{JUSTIFICATION_PLACE}}). For simple, narrowly scoped functionality, consider a small local implementation when it is easier to maintain and verify. For security-sensitive functionality, especially cryptography, authentication, and complex parsing, use or retain established libraries or vetted platform APIs rather than hand-rolling replacements. Retain other specialized libraries when replacement would increase security, correctness, or maintenance risk.
- Inspect the resolved transitive dependency tree before adding or upgrading a library ({{TREE_COMMAND}}). Prefer suitable options with fewer transitive dependencies, and avoid bringing in large dependency trees for functionality the project barely uses. Explain why any substantial increase is necessary and assess its update burden.
- When changing existing dependency usage, identify unused or redundant libraries and unnecessary optional integrations as removal candidates. Remove them only within the authorized task scope and after checking code, dynamic loading, configuration, scripts, tests and build tooling ({{BUILD_TOOLING}}). Preserve behavior and supported runtime compatibility ({{RUNTIME_SUPPORT}}), verify the changes, and explain justified retention. For a full reduction pass, use `/trim-reaper:trim-reaper assess`.
- Before adding or upgrading a library, verify the exact package name and publisher against the project's own documentation or repository, and check its registry entry live ({{REGISTRIES}}). Do not trust registry metadata alone. Never select package names, versions or commit hashes from model memory. Investigate lookalike names, unexpected ownership changes, and unfamiliar new packages before proceeding.
- Use the latest stable, supported release compatible with the project. Scrutinize very recent releases and unexpected maintainer or release changes; absence of an advisory is not evidence that a release is safe. Explain any choice of an older release.
- The project is {{LICENSE}}-licensed and is distributed as {{DISTRIBUTION}}. Before adding or upgrading a library, check its license and those of its transitive dependencies for compatibility with that distribution. Preserve required notices and flag unclear or incompatible terms for the repo owner before proceeding.
- Assess maintenance through support status, unresolved issues, security responsiveness, and compatibility with supported runtimes. Treat release frequency as one signal; a mature, stable library may need few releases. Reject archived, deprecated, or abandoned projects.
- Check current security advisories from official project sources and relevant advisory databases ({{ADVISORY_SOURCES}}). Report the sources and date checked, affected versions, and applicability to this project. Avoid versions with known applicable vulnerabilities. If advisory lookup is unavailable, stop and report that limitation before adding or upgrading the dependency; do not describe an unchecked version as vulnerability-free.
- Keep updates scoped to the task. Let the package manager resolve transitive dependencies; avoid unrelated upgrades, forced overrides, and manual edits to lockfiles that bypass compatibility constraints. Prefer a compatible parent-library update when a transitive dependency needs remediation.
- Before updating, review release notes, migration guidance, and dependency constraints for breaking changes. Explain concrete effects on this project and the required migration work. If an update requires a broader migration or hits a compatibility blocker, stop and report the evidence and options before expanding scope. Do not repeatedly attempt speculative upgrades or fixes; resume only with new evidence or an agreed migration plan.
- If you cannot verify these requirements, stop and report the blocker. Do not add or upgrade the dependency unless the repo owner explicitly accepts the identified risk.
