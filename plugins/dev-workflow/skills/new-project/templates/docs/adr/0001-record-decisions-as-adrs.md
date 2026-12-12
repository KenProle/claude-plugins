# 0001. Record lasting decisions as ADRs

- **Status:** Accepted
- **Date:** {{DATE}}

## Context

The reasons behind decisions end up in pull request descriptions and in OpenSpec proposals and designs, which move to `openspec/changes/archive/` once a change is done. Decisions that outlive their change (which external services are allowed, data conventions, security boundaries, how releases work) end up as rules with no reason attached, and a later reader, person or agent, can't tell whether a rule still applies.

## Decision

Lasting decisions get a short record in `docs/adr/`, numbered and never rewritten. An OpenSpec change that makes one links or adds a record from its `design.md`. Specs keep saying *what* the project does; records say *why*.

## Alternatives considered

- Leaving reasons in archived proposals: hard to find, and some decisions span several changes.
- Putting records inside `openspec/`: OpenSpec's validation would have to tolerate files it doesn't own.

## Consequences

A rule in CLAUDE.md or a spec can point to the record that explains it. Reversing a decision means writing a new record, which makes the reversal visible.
