<!-- Template for /dev-workflow:new-project (plugins step). Becomes .claude/claude-security-guidance.md, which
     Anthropic's security-guidance plugin adds to its end-of-turn diff review (and its single-shot commit
     review, but not the agentic commit reviewer), when the session's working folder is the repository's
     top folder, or below it in a session that started there.
     Fill every {{…}} from the survey, the CLAUDE.md "Security-sensitive areas" and, later, the threat model.
     Every line must be true of this code. Delete a section that doesn't apply rather than leave it vague.
     Write checks, never exclusions ("X is safe, don't flag it"): the reviewer honours exclusions, so they can
     hide findings, and an edit to this file is a security-relevant change. In a public or internal repository, don't
     describe a weakness that isn't fixed yet. Keep it well under 8 KB, a budget shared with any user-wide
     ~/.claude/claude-security-guidance.md, and delete this comment. -->
# Security guidance for {{PROJECT_NAME}}

{{One paragraph: what the project is, where it runs, and its trust boundary. Say what keeps one user's or tenant's data from another (for example database row-level security, a server-side authorization layer, OS permissions), and who counts as an attacker (for example any signed-in user who isn't a member, anyone who can open a pull request, input files from the network).}}

## Access control

- {{Where authorization is enforced, and what a change must not do: for example "a permission check only in client code is a finding", "every new endpoint calls require_role", "every table has row-level security scoped to the caller's tenant".}}

## Untrusted input

- {{Which inputs are untrusted (user text, uploaded files, URLs, CLI arguments, environment, data from other services) and how each must be handled: rendered as text, parsed with a limit, passed to subprocesses without a shell, resolved inside a base folder.}}

## Secrets and configuration

- {{Which secrets exist and where they may live; which values reach a public bundle or binary; what must never be logged.}}

## Data and migrations

- {{For a project with a database: the migration rule (for example additive only, applied on merge) and what a schema change must not do.}}

## CI and release

- {{Which workflows hold secrets, and what a workflow change must not do (for example pull_request_target, untrusted text in run: steps, unpinned actions, wider permissions).}}
