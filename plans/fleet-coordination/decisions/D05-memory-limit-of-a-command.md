# Memory limit of a command

## Context

The kernel chooses what it ends when a machine runs out of memory. On 26 December the limit of the whole service was missing, and its policy stopped the session together with the type check.

## Decision

- Each heavy command runs in a systemd scope of its own, `876-heavy-<id>.scope`, with `MemoryMax`, `MemorySwapMax`, `OOMPolicy=continue` and a higher `oom_score_adj` than any session.
- A heavy command that did not come through the guard is moved into such a scope when the scanner finds it.
- `MemoryMax` is 1.5 times the expected memory, at least 2 GB, and at most the machine's memory less the reserve.
- When a command ends at its limit, its agent reads one message with the command, the peak, the limit and what to do: run a smaller part, give `--memory`, or use the suggested machine.
- Agent sessions get no limit from this plan. Workers keep theirs.

## Rationale

A move into a scope was tested on hz-main (systemd 259): the process passed its limit and ended, and its parent and sibling went on.

## Alternatives considered

- **`systemd-oomd` or `earlyoom`.** They choose by pressure or size and can end a session.
- **A limit for the session.** A session that reaches it ends, which is the problem.

## Consequences

Memory that a process used before the move stays charged to its old group. The scanner therefore has to find it early.
