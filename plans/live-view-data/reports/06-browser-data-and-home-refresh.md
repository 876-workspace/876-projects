# Browser data for the live records written

## Summary

The web app has five routes for the live records and a hook, `useLiveRecords`, that holds them and keeps them current with changes. No page uses the hook, and nothing looks different. The web typecheck was not run. Nothing is committed.

## Changes

- `sdk/src/live-order.ts` gives the order of both levels with `compareLiveOrchestrators` and `compareLiveAgents`. A record without `started_at` is placed by `queue.since`, and without either it counts as the newest.
- The five routes under `src/app/api/live` check access, refuse unknown parameters with 422 and pass the rest to `projects.live`.
- `live/not-found` answers 404 and `live/cursor-expired` 410. The body of the second is `{ "error": message, "code": "live/cursor-expired" }`.
- `applyLiveChanges` replaces, adds and removes records, and returns the same list when nothing differs, also for a record that arrives again unchanged.
- `useLiveRecords` runs on `useLiveSnapshot`. The cursor of a list of several requests is that of the first one, and an answer that the poll drops does not move the cursor.

## Changed files

- `sdk/src/live-order.ts` (new), `sdk/src/contracts.ts`, `sdk/src/index.ts`
- `.changeset/live-record-order.md` (new)
- `src/app/api/live/orchestrators/route.ts`, `orchestrators/[orchestratorId]/agents/route.ts` and `route.test.ts`, `agents/[agentId]/route.ts`, `agents/[agentId]/todos/route.ts`, `changes/route.ts` (new)
- `src/app/api/_lib/live-api.ts` (new), `src/app/api/_lib/error-status.ts`
- `src/lib/clients/projects.ts`
- `src/types/live-records.ts` (new)
- `src/features/agents/live/apply-live-changes.ts`, `use-live-records.ts` and their tests (new)

## Verification

| Check | Result |
| --- | --- |
| `pnpm exec vitest run src/app/api/live src/app/api/_lib src/features/agents` | 398 tests in 39 files passed |
| The same without `src/features/agents`, plus `src/features/agents/live`, after the last test edit | 27 tests in 6 files passed |
| `vitest run` in `sdk` with `boundaries`, `live-view`, `resources/live` and `client` tests | 35 passed |
| `NODE_OPTIONS=--max-old-space-size=3584 pnpm --filter @876/projects typecheck` | No errors. A first attempt was cut off when the session ended |
| ESLint on the new and changed source and tests, without `contracts.ts` and `index.ts` | No errors |
| `prettier --check` on the changed and new files | Passed, before this report was written |
| `pnpm check:architecture` | Passed |
| `pnpm exec tsc --noEmit` (web app) | Not run: the orchestrator runs it on powerhouse |
| Routes against a running API | Not run: the API is Phase 3 and Phase 4 |

## Deviations

- The order of work follows "Built beside the other phases": the hook is written against `projects.live` and the contract types, and `LiveAgent` in the Brief is `LiveAgentRecord`.
- Added beyond the scope table: `src/app/api/_lib/live-api.ts` for what the five routes share, `src/types/live-records.ts` for the types of the hook, `get live()` in `src/lib/clients/projects.ts`, and the changeset.
- The routes check the names and types of the parameters. The API checks the highest `limit` and the `expand[]` paths.

## Known limitations

- `orchestrator` of the hook is null until a change names the orchestrator, because no browser route reads one orchestrator. A full read keeps the last one.
- The hook reads `initial` once. An `initial` for a list of agents is taken as complete until the next full read, so a server page that lacks running or queued agents stays so for up to 10 minutes.
- A queued orchestrator carries no time, so the browser places it first after a change. The API places it by the time it was made.
- When the orchestrator or `scope` changes, the hook returns no records until the new list is read.
- One refresh asks for at most 100 records of a list, and `changes` is asked with its default limit of 50. More changes than that read the list again.

## Follow-up actions

- Run the web typecheck.
- Make the API use `compareLiveOrchestrators` and `compareLiveAgents`. The Phase 3 worktree has its own `newestFirst` and `STATE_ORDER` in `live-record.mapper.ts`, which order by `startedAt ?? createdAt`: pass that value as `started_at`.
- This sub-agent sent no session updates, as the worker setup asks. One `projects_context` call with the Brief timed out, so whether it recorded an attempt is unknown.
