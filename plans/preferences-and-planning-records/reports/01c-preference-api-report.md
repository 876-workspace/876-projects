---
brief: 01c-preference-api
status: complete
result: Preference API now enforces actor permissions, revisions, locks and audit, serves definitions, and adds agent preferences to guidance_resolve.
worker:
  harness: claude-code
  account: claude2
  model: sonnet
  effort: medium
started: 2026-11-09T16:25:00Z
ended: 2026-11-09T16:36:00Z
attempt: 1
---

# Phase 1c report: Preference API

## Outcome

Complete. Sets and clears check the actor (user scope only by that user; other scopes need settings.edit or a service caller), reject stale revisions and writes under a broader lock, write one audit row per change in the same transaction and advance the guidance version. Reads with another user's userId are forbidden and user rows are otherwise excluded. `GET /preferences/definitions` is served before `/:key`. `guidance_resolve` now returns `preferences` from `agentPreferences`.

## Changes

| Path | Change |
| ---- | ------ |
| apps/api/src/http/errors.ts | Four Phase 01 error codes, exact messages |
| apps/api/src/modules/guidance/guidance.repository.ts | `bumpGuidanceVersion` export |
| apps/api/src/modules/guidance/guidance.service.ts | `resolve` sets `result.preferences` |
| apps/api/src/modules/guidance/guidance.service.test.ts | mock `agentPreferences`, assert `preferences` |
| apps/api/src/modules/preferences/preferences.repository.ts | transactional upsert/remove with revision, conflict and audit; `listValues` user-row filter; `Prisma.DbNull` for null audit value |
| apps/api/src/modules/preferences/preferences.service.ts | actor rules, lock check, `definitions`, `agentPreferences` |
| apps/api/src/modules/preferences/preferences.controller.ts, preferences.routes.ts, index.ts | session-or-key guard, actor, definitions route, new query/body fields, export `agentPreferences` |
| apps/api/src/modules/preferences/preferences.service.test.ts | rewritten per brief |
| sdk/src/resources/preferences.ts | userId/keys, projectId on set, `definitions()` |

## Contracts added or changed

Errors `projects/preference-revision-conflict` (409, details `{revision}`), `projects/preference-forbidden` (403), `projects/preference-locked` (409, details `{lockedBy}`), `projects/preference-profile-unknown` (404). Route `GET /v1/organizations/:org/preferences/definitions`. Query `userId`, `keys` on list/retrieve; `expectedRevision` on delete; optional body `projectId` on set (lock check only). SDK `preferences.definitions(org)`.

## Decisions taken and deviations

- `z.toJSONSchema` failures return `jsonSchema: null` per key (try/catch); not observed to be needed in the real catalog tests.
- Revision-conflict and locked errors carry values both as message params and `details`.
- `agentPreferences` and `definitions` accept an optional definitions parameter (default the catalog) so tests can pass fixtures.
- Delete `expectedRevision` is coerced from the query string in the controller.
- No SDK resource test file exists for preferences; none added.

## Verification

| Command | Result | Observed / not run / could not run here |
| ------- | ------ | --------------------------------------- |
| `pnpm --filter @876/projects-api exec vitest run src/modules/preferences src/modules/guidance` | 4 files passed, 1 skipped; 44 passed, 11 skipped | observed |
| `pnpm --filter @876/projects exec vitest run src/resources` | 65 files, 369 tests passed | observed |
| `pnpm exec eslint` on changed files | 0 errors; 1 pre-existing unused-import warning (`retrieveSession`) | observed |
| API/SDK tsc | types not checked on this host | not run |
| DB-backed repository transaction | not exercised (service tests mock the repository) | not run |

## Out-of-scope edits

none

## Not done

none

## Notes for the orchestrator

Repository `upsertValue`/`removeValue` are untested against a real DB here; a delivery-db style integration check would cover them. Service signatures now take `actor` as the 3rd/4th argument; MCP (01d) and any other caller must use the HTTP route.

## Orchestrator review (attempt 1)

Verdict: accepted
Fixes: none
Checks: `pnpm exec vitest run src/modules/preferences` (apps/api) — see run; diff limited to brief scope — observed; repository transactions not run against a real DB — not run
Notes for later briefs: service functions take `actor`; MCP (01d) goes through the HTTP route. Unused `retrieveSession` import warning pre-existing.
