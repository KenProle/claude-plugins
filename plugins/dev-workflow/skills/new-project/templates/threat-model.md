<!-- Template for /dev-workflow:new-project (threat-model step). Copied by the threat-model step only, never by the docs step. Fill every {{…}} from a
     Grim Prompter run and your own read-only checks; delete sections that don't apply
     (for example Privacy when the project holds no personal data, saying so in Scope).
     Never leave a placeholder, never state as verified what was not observed, and never
     fill a gap with an assumption. Keep Grim Prompter's run folder (threat-model/) out of git. -->

# Threat model

What can go wrong with {{PROJECT_NAME}}'s security and privacy, what already stops it, and what to do about the rest. The [ADRs](adr/README.md) say why it is built this way.

- Date: {{DATE}}. Source revision: `{{BRANCH}}` at `{{COMMIT}}`{{; controls added by the setup PR are marked pending merge}}.
- Method: [Grim Prompter](https://github.com/KenProle/grim-prompter) (commit `{{GRIM_PROMPTER_COMMIT}}`) {{quick|deep}} **{{ARCHITECTURE}}** review{{ plus privacy}}, read-only, using STRIDE-style questions as coverage lenses on each trust boundary (not the separate STRIDE method{{, unless stride-per-element was run}}).
- Severity rubric: Critical (exploitable remotely, data breach or full compromise), High (exploitable with some conditions, significant data exposure), Medium (limited impact or needs authenticated access), Low (theoretical or defense in depth), Info (best practice, no current risk). From the [security-auditor](https://github.com/KenProle/agent-skills/blob/main/agents/security-auditor.md) agent. Grim Prompter assigns no severities; these are this write-up's judgement.
- **What did not run:** {{for example: the six-stage deep run, any test, any read of production settings}}. "Verified" below means read in the repository or returned by a named command on the date above; everything else is marked **inferred** or listed as a gap. A threat model does not certify that the system is secure.

## Summary

| ID | Finding | STRIDE | Severity | Basis |
|---|---|---|---|---|
| {{TM-1}} | {{one line}} | {{category}} | {{severity}} | {{Verified (how) / Inferred / Gap}} |

{{Two or three sentences: what held up, and where the highest risks are.}}

## Inspection coverage

- **Read in full:** {{files}}
- **Read in part or searched:** {{files and what was searched for}}
- **Commands and APIs (read-only):** {{for example `gh api …/branches/main`}}
- **Not inspected:** {{production settings, dashboards, account security, …}}
- **Unmapped boundaries:** {{crossings that could not be traced}}

## System model

### Assets

| Asset | Why it matters |
|---|---|
| {{asset}} | {{why}} |

### Actors

- {{Anyone on the internet, users by role, the repository owner, AI agent sessions, the supply chain}}

### Trust boundaries

<!-- A Mermaid diagram with one subgraph per trust zone, then one line on boundaries inside
     a component (for example row-level security inside the database). Include the code
     path to production (branch, CI secrets, deploy) and agent sessions: both are boundaries. -->

## Existing controls

| Control | Where | Threats it answers |
|---|---|---|
| {{control}} | {{file or setting}} | {{threats}} |

## Threats and treatments

Each treatment is proposed, not done. Each verification plan has not been run.

### {{TM-1}}: {{title}}

- **Severity:** {{severity}}. **STRIDE:** {{category}}. **Basis:** {{verified / inferred / gap}}.
- **Evidence:** {{file:line or command output}}
- **Scenario:** {{actor, what they can reach, what they need, what happens}}
- **What still stands:** {{controls that limit it}}
- **Treatment:** {{options, with trade-offs}}
- **Verification:** {{a read-only or safe check; pass, fail and inconclusive}}

### Considered and not raised

- {{scenario}}: {{why it does not apply here, and how that was checked}}

## Privacy

### Data inventory

| Data | Whose | Where | Who can see it | Kept until |
|---|---|---|---|---|
| {{data}} | {{people}} | {{store}} | {{readers}} | {{retention}} |

### Findings

- **{{P-1}}, {{severity}}. {{title}}.** {{evidence, harm, treatment}}

## Gaps to settle

| ID | Unknown | What would settle it |
|---|---|---|
| {{G-1}} | {{what isn't known}} | {{who checks what, where}} |

## Keeping this current

Update this file in the same pull request when a change adds a trust boundary, an external service, a sign-in method, a secret or a new kind of personal data, changes access rules, or fixes a finding here. Grim Prompter's change review needs the earlier run's JSON from `threat-model/`, which stays out of git, so it works only on the machine that kept that folder; elsewhere run a fresh quick review. Re-run Grim Prompter's quick review when a change is large enough to move the boundaries. Run its full six-stage deep review before a major milestone ({{MILESTONES, for example opening to outside users, multi-tenancy, payments}}) and about once a year; next one: {{NEXT_DEEP_REVIEW: issue link or date}}.
