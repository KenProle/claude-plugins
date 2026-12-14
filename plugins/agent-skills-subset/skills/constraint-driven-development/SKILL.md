---
name: constraint-driven-development
description: Stops agents quietly lowering a project's quality bar. Watches the diff for a weakened bar — new @ts-ignore, eslint-disable or oxlint-disable suppressions, skipped or deleted tests (including pgTAP skip), assertions stripped out, unimplemented stubs, thresholds edited down — and holds measured numbers such as coverage or bundle size where they are today instead of inventing targets. Use when an agent keeps silencing checks or skipping tests to get to green, when reviewing a diff for a lowered bar, when you need a coverage or performance threshold and don't know what number to pick, or before an autonomous loop whose only gate is a test suite the agent also wrote.
---

> Adapted from addyosmani/agent-skills at 57d90c8 (MIT). See ../../NOTICE.md for what changed.

# Constraint-Driven Development

## Overview

Other skills describe what good looks like: a review checklist, a test-first cycle, a threat list. All of that lives in prose the agent reads and may or may not follow, and none of it survives the end of the session.

This skill does two narrower things that outlive the conversation and can be checked mechanically: it guards the bar the project already has against being quietly lowered (the floor), and it holds measured numbers where they are today (the ratchet).

The reason matters. When you wrote the code, reading it told you whether it was any good. An agent writes more in an afternoon than you will read that week, so the judgement moves out of your head and into checks that run around the loop. Those checks need to exist, they need numbers you actually chose, and they need to fire close enough to the work that the agent fixes its own output.

Spec-driven development says what to build. Test-driven development proves it works. Constraint-driven development keeps "good enough to ship" from slipping one convenient exception at a time.

This skill installs nothing and does not edit the project's agent instructions or package scripts. It uses `git diff` and the checks the project already runs. If a new tool is needed, follow the project's dependency policy and ask the owner first.

## When to Use

Apply this skill when:

- An agent is producing volume nobody is reading line by line
- An agent keeps silencing checks or skipping tests to get to green
- Reviewing a diff for moves that lower the bar
- Coverage, performance, or accessibility numbers get argued about per-PR instead of decided once
- You're about to run any autonomous loop, and the only thing standing between it and main is a test suite the agent also wrote

**When NOT to use:**

- One-off scripts, spikes, throwaway prototypes
- The user wants a code review right now — use the project's review workflow
- Pre-product-market-fit code with a two-week expected lifetime — the floor below is still worth it, the rest isn't

## The Floor

Always enforced, no setup required:

- No new suppression comments: `@ts-ignore`, `eslint-disable`, `oxlint-disable`, `# noqa`, `# type: ignore`
- No new skipped tests: `.skip`, `xit(`, and in pgTAP `skip(` or `todo_skip(`
- No unimplemented stubs: `throw new Error("Not implemented")`, empty `catch {}`
- No skipped or deleted tests without a reason in the commit message
- No secrets in source
- The project's checks and thresholds (CI workflows, lint and test config, any file where the bar is written down) do not get weakened to make a change pass

## Guard the Bar Itself

Someone will point out that if the agent writes the code and the checks, the checks prove nothing. Half right, and worth engineering around.

Agents don't craft clever loopholes. They hit a red check and take the cheapest road to green. Watch for these five moves in the diff, at review time:

1. **The threshold moved.** A budget lowered, a severity dropped, a check removed from CI or from the fast stage. Compare the project's check configuration (CI workflows, lint and test config, and any file where the bar is written down) against its state at the branch point.
2. **A test got easier.** `.skip` added (or pgTAP `skip(` / `todo_skip(`), a test file deleted, assertions pulled out of tests that stayed.
3. **A checker got silenced.** New `@ts-ignore`, `eslint-disable` or `oxlint-disable`. Four suppressions deserve special attention because they switch off a check you're relying on: `istanbul ignore` drops code from coverage instead of testing it, `Stryker disable` hides a surviving mutant, `nosemgrep` and `gitleaks:allow` do it for security findings.
4. **Work is unfinished.** A stub that throws, an empty `catch` turning a failure into silence. A new `TODO` is worth a note in review, not a failure: it may be a tracked follow-up, but it should not stand where the implementation should be.
5. **An exception appeared.** A new ignore entry, per-path rule override, or exceptions row nobody discussed.

None of this needs tooling beyond `git diff`. Tightening the bar should be silent; loosening it should be loud.

The floor has no de facto tool of its own, so an agent asked to enforce it tends to write a checker from scratch, and two agents write two different ones. A reference implementation ships with this skill in [references/floor-guard.md](references/floor-guard.md) (diff-scoped, exit `0`/`1`/`2`, patterns adaptable per ecosystem). It fails on moves 2 to 5. For move 1 it fails only on a loosened threshold in `CONSTRAINTS.md`; for other check-config files it prints a note, and a person or agent reads that diff. Adapt that rather than reinventing it, so the mechanism is the same across runs and stacks. It uses only `git` and Node's standard library, so it adds no dependency; at review time you can apply its checks by reading the diff, and adding it to the project as a script is the owner's call.

**Not all checks are equally circular.** Rank them by one question: can the agent make this pass by writing code that doesn't work?

- **External** — axe-core encodes WCAG, `osv-scanner` reads a vulnerability database, Lighthouse measures a real browser. The agent can't argue with these.
- **Project** — your lint rules, your layer boundaries. A human owns the file.
- **Suite** — your own tests. Most useful, and the only genuinely circular one.

A bar made entirely of the third kind is worth less than one with an outside opinion in it. Check that at least one external constraint is present.

## Ratchets, When You Don't Have a Number

Set 80% coverage on a codebase at 62% and you get a red build forever, then a team that learns to ignore red builds.

The alternative asks for no decision: record where you are, then refuse to get worse. Write down today's number and a direction (must not fall, must not grow) where the project already records its bar; if there is no obvious place, ask the owner where it should live rather than creating a new file, and use the PR description for a one-off. Every check compares against the recorded value, not an aspiration. When a number improves, update it; when it drops, that's the finding.

This also answers a fair objection to training. Models are rewarded for passing tests, which you can evaluate in seconds. Architectural rot shows up over months and never reaches the weights. A ratchet is the missing penalty, written down where the build can see it.

| Constraint | Default | Why this number |
|------------|---------|-----------------|
| Project coverage | today's value, must not fall | No argument needed to adopt |
| Exception lifetime | 90 days | Long enough to plan the fix, short enough to remember |
| Ratchet tolerance | 0.5% | Absorbs drift when an unrelated file moves the number |

State the number and the reason together. A threshold without a rationale gets deleted by the next person who hits it.

## Common Rationalizations

| Excuse | Reality |
|--------|---------|
| "We'll add constraints once the code settles" | Code settles around whatever was allowed while it was moving |
| "The tests are the constraints" | Tests you wrote prove you agree with yourself; they say nothing about coverage of new code, dependency risk, or bundle growth |
| "We can't hit 80% coverage" | Then don't set 80%. Set today's number and hold it |
| "This will slow the agent down" | Only if you put slow checks in the fast loop. That's a placement error, not an argument against constraints |
| "I'll remember what our standards are" | The agent won't, and it's writing most of the code |
| "Constraints will block us shipping" | An exception with an owner and a date unblocks you. Deleting the constraint unblocks everyone forever |

## Red Flags

Stop and reconsider if you notice:

- A budget was set that the codebase fails today, with no plan to reach it
- Every constraint is checked by the project's own test suite, with no external opinion
- A check or threshold changed in the same commit as the feature that was failing
- An exception has no owner, or an expiry more than a year out
- The agent proposed relaxing a threshold instead of fixing the code

## Verification

The skill was applied correctly when:

- [ ] The diff was checked for the five moves, and each one found was fixed or raised with the owner
- [ ] The floor passes on the current codebase without changes
- [ ] At least one constraint is external (not judged by this project's own tests)
- [ ] Measured-only metrics record today's value and a direction
- [ ] Exceptions have an owner and an expiry date
- [ ] A trial run on the current branch produces no failures the user disagrees with

## See Also

- `interview-me` — the one-question-at-a-time discipline for asking the owner what the bar should be
- `test-driven-development` — the suite that coverage constraints measure
- `performance-optimization` — where the performance numbers come from
