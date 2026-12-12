# Architecture decision records

One record per lasting decision: a choice a later reader would question, the reversal of an earlier choice, or a rule that outlives the change that made it (a new external service, a data-model convention, a security boundary). Routine feature decisions stay in the change's proposal.

- Files are `NNNN-short-name.md`: four digits, never reused. Copy [`0000-template.md`](0000-template.md).
- An accepted record is not rewritten. A reversed decision gets a new record, and the old one's status becomes `Superseded by NNNN`.
- A record written after the fact says so, and is checked against the code or the proposal it cites; nothing is recorded from memory.

| # | Decision | Status |
|---|---|---|
| [0001](0001-record-decisions-as-adrs.md) | Record lasting decisions as ADRs | Accepted |
