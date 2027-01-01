# Agents page on the live records

## Objective

The Agents page reads the first level for its list, and a card's sessions when it is opened, as Home does. The counts say how many running agents are quiet.

## Scope

- `src/features/agents/agents-page.tsx`, `src/app/(app)/agents/page.tsx`, `src/features/agents/fleet`
- `src/features/home/home-agent-card.tsx`: move it to `src/features/agents`, for both pages
- `src/features/agents/presence/live-adapter.ts`
- `apps/api/src/modules/agent-sessions/live-record.*`, `sdk/src/types/live-records.ts`, `sdk/src/resources/live.ts`

## Current code

- The page reads `/api/agent-sessions?state=live&limit=50` every 30 seconds: 227 KB for three orchestrators. Home reads 2.3 KB with `useLiveRecords`, and gets changes every 15 seconds while something runs.
- `agent_counts.running` has no health check, so `isLiveOrchestrator` lists a run in which nobody works.
- The rules of the format are in `plans/live-view-data/plan.md` and its Decisions.

## Target design

1. With the filter "Live", list and counts come from `useLiveRecords`, through `groupOrchestratorsByPerson` and `PersonCards`. An opened card reads its own sessions.
2. The filters harness and project go to the API. "Ended" and "All" keep the session list, because the live records hold no ended orchestrators.
3. The machine over the cards comes from the fleet read that the page already makes.
4. `?session=` still opens that session.
5. `agent_counts` gets `stalled`, a part of `running`. Home and Agents list a stalled orchestrator only while a worker under it is not stalled. An older client ignores the field.
6. Cards on Home and Agents may show the latest result and the worker logos again if level 1 can hold them inside its size limit. Measure first; leave it out if it does not fit.

## Tests to write

- With "Live" the page makes no request to `/api/agent-sessions?`.
- Opening one card makes one request for each of its orchestrators.
- "Ended" still lists ended sessions.
- An orchestrator with one stalled and one active worker has `running` 2 and `stalled` 1.

## Checks

The typecheck of each changed package, ESLint on the changed files, and the tests named here. Write real numbers in the report, also of failures.
