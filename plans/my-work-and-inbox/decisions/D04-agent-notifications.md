# The Inbox gets only agent changes that need a person

## Context

One Run can emit dozens of events. The owner wants PWA notifications that don't duplicate harness notifications (Claude Code, Codex, T3 Code already notify).

## Decision

- New notification kinds:
  - `agent.needs-input`
  - `agent.needs-approval`
  - `agent.failed` (Execution `failed`, `killed`, `interrupted` or `quota-exhausted`)
  - `agent.stale` (non-terminal Run with no fresh presence)
  - `agent.ready-for-review` (Run complete and the Issue closed by the agent)
- The recipient is the Run's `createdByUserId`.
- `dedupeKey` is `run:<runId>:<kind>:<executionId>`, so retries never add a second item.
- Progress, start and success without review go to Activity only.
- Each kind can be turned off in notification preferences. `agent.ready-for-review` is on by default, and so is `agent.failed`.

## Alternatives considered

Notify on every Execution status change: too noisy. No agent kinds at all: failures would go unseen when the harness is closed.

## Consequences

Phase 3 adds the kinds and writes them from the delivery module at the transitions above.
