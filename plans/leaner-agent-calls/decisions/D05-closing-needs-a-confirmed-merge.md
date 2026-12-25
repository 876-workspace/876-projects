# Closing needs a confirmed merge

## Context

`eight76 run finalize --pr` closes work after a merge, and confirms the merge with `gh` on the machine. An agent on the MCP uses four or more separate calls instead, and can close work that is not merged.

## Decision

- `work.deliver` uses the same service as finalize, `finalizeRun` and `closeDeliveredIssues`. It adds no second way to close.
- The merge must be confirmed by the connected GitHub app or by `gh` where the MCP server runs. The word of an agent is not enough.
- The pull request's line `Issues:` decides what closes. An Issue that is not named stays open and is listed.
- It removes no worktree and ends no session except the caller's Run sessions, which finalize ends today. Files on a machine stay the job of `eight76 run finalize`.

## Rationale

One rule for closing is easier to trust than two.

## Alternatives considered

- **Let the agent pass a list of Issues to close.** It closes the wrong ones as easily as today.

## Consequences

Without a confirmed merge the answer says what is missing and changes nothing.
