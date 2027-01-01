# Handovers between orchestrators

## Objective

When one orchestrator takes over from another, or changes its model, the card shows it: who, when and why.

## Scope

- `apps/api/src/modules/agent-sessions`: `agent-session.takeover.ts`, `live-record.*`
- `sdk/src/types/live-records.ts`, `sdk/src/resources/live.ts`
- `src/features/agents/presence`: `takeover-trail.tsx`, `live-scope-card.tsx`, `live-adapter.ts`

## Current code

- `takeOverIdleSessions` ends the idle top-level sessions of the same person on the Run and moves their workers. Check if it writes `continuation_of_execution_id`: of 4,314 sessions only 4 top-level ones had one.
- `TakeoverTrail` draws the earlier attempts of a worker as a short list, from logo to logo.
- An ended orchestrator is not in the live list, so the page cannot know it.

## Target design

1. A takeover writes the predecessor and the reason on the successor. An orchestrator that joins a Run whose last orchestrator ended within 24 hours, for the same person, gets that one as predecessor, on whichever account it runs.
2. `live.orchestrator` gets `predecessors`: at most 3, newest first, each with `id`, `model`, `harness`, `started_at`, `ended_at` and `end_reason`. It is absent when empty. Level 1 stays within its size limit.
3. A change of model or effort in one session is a handover too, with the reason "changed model". It needs the events of Phase 9; until then leave it out.
4. The card shows the list with `TakeoverTrail` under the lead's model when it is opened.

## Tests to write

- A takeover and a later join each give a predecessor. A session of another person gives none.
- The card draws two predecessors in order.

## Checks

The typecheck of each changed package, ESLint on the changed files, and the tests named here. Write real numbers in the report, also of failures.
