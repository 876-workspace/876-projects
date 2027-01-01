# Replay of a Run

## Objective

A person opens a Run as the live view showed it at an earlier moment, and steps through its starts, handovers and results.

## Scope

- `apps/api/prisma/schema/delivery.prisma`, one migration
- `apps/api/src/modules/agent-sessions`, `apps/api/src/modules/delivery`: the writers of the fields, and a new read
- `sdk/src`: types and resource
- `src/app/(app)/runs/[runId]` and the cards in `src/features/agents/presence`

## Current code

- Kept with times: start and end of sessions with model, effort and end reason; runtime events; delivery events; reports; attempts.
- Kept as the last value only: title, stage, note, activity. Check also the to-do list, the Run and the parent of a session.

## Target design

1. First write `reports/09-what-can-be-rebuilt.md`: for each part of a card, where its past comes from, or that it is lost.
2. Record changes as in `decisions/D04-how-the-history-of-the-live-view-is-kept.md`: one table of changes, written by one function that all writers of these fields use, in the same transaction.
3. `GET /delivery/runs/:id/replay?at=<unix>` returns the live records of the Run at that moment, in the format of the live records, and a list of the moments at which something happened. It follows the rights of the Run.
4. The Run page gets a tab "Replay": the same cards, a slider over the moments, Play, and the time. Cards say "Not recorded" for a part that is unknown.
5. With the events, Phase 5 can show a change of model inside one session. Add it if Phase 5 is merged.

## Tests to write

- A Run with a start, a stage change, a handover and an end gives the right cards at four moments.
- A writer that fails leaves neither the value nor the event.
- A person without rights to the Run gets what the Run page gives them.

## Checks

The typecheck of each changed package, ESLint on the changed files, and the tests named here. Write real numbers in the report, also of failures.
