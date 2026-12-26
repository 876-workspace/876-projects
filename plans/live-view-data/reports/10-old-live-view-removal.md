# Old live view removed

## Summary

The old live view shape and `GET /delivery/agent-sessions/live` are gone, and `LiveAgentRecord` is now `LiveAgent` in the SDK, API and web. The command line and MCP had no use of the old names and needed no change. The changed tests pass. The integration tests were skipped, because there is no test database. Typecheck: not run. Nothing was tried against a real API, and nothing is committed.

## Changes

- SDK: `live-view.ts` and its test, `liveAgentSchema`, `agentSessions.live` and the `live-view.js` export are deleted. `LiveScope` comes from `types/live-records.ts`.
- API: the route, controller function, `liveSchema`, `agent-session.live.ts` and its test are deleted. `nameOwners` is now in `agent-session.owner.ts`, beside `ownerOf`, and takes a flat list of people.
- API: the `everyRoot` option of the session list is deleted, as only the old view used it.
- `.changeset/old-live-view-removal.md` says that the tools on every machine have to be updated.

## Old API test cases

| Old case | Counterpart |
| --- | --- |
| A member gets their own orchestrators and workers by default | `live-record.routes.test.ts`: "gives a member their own orchestrators, and the team on request", and the new "gives a member the machine and account of their own orchestrator's workers" |
| Another's and an unowned agent's machine, account and runtime are left out of a member's team view | Same file: "leaves another's and an unowned agent's machine, account and queue detail out for a member", now with an unowned agent. The owner's name is in the new "names the owner no claim names". A live record has no runtime field. |
| An organization admin and a service credential see every machine and account | Same file: "shows ... every machine, account and detail" |
| The creator of a Run is not taken as the owner of a session on it | New in the same file, with the same name |
| Agents in Projects the viewer cannot read are left out | `live-records.integration.test.ts`: "counts at level 1 what level 2 lists" and "says nothing of a change in a hidden Project". The live routes are also in `project-access-matrix.integration.test.ts`. Not run here. |
| Every running agent is kept past the session list limit | New in the routes test: "lists every running orchestrator, however many sessions have ended" |
| A query the route does not know is refused | "refuses a parameter it does not know", plus the new case "a scope it does not know" |

## Verification

| Check | Result |
| --- | --- |
| Vitest, API: `live-record.routes`, `live-record.changes`, `live-record.mapper`, `agent-session.service`, `agent-session.routes`, `agent-session.schemas` | 202 passed |
| Vitest, API: `live-records.integration` | 12 skipped, no test database |
| Vitest, SDK: `live-text`, `boundaries`, `client`, `publication`, `resources/live` | 38 passed |
| Vitest, command line: `live-command` | 9 passed |
| Vitest, MCP: `agent-session-tools` | 39 passed |
| Vitest, web: `apply-live-changes`, `use-live-records` | 15 passed |
| ESLint on the changed source files | No errors. Warnings on unused names in `agent-session.service.ts` and `live-record.service.ts`, none added here |
| Prettier on the changed TypeScript files | Passed |
| `git grep` outside `plans` and changesets | No `formatLiveLines`, `liveAgentSchema`, `LiveAgentRecord` or old route |
| Typecheck | Not run |

The `git grep` for the plain text `agent-sessions/live` still finds one import of `modules/agent-sessions/live-record.mapper.js` in the access matrix test. It is a file path, not the route.

The API tests needed the Prisma client, which was generated in `apps/api/src/db/generated`. Git ignores it.

## Deviations

- The unused `account` field of `AgentSession.runtime` is deleted: only the old view filled it.
- The changeset is a new file, not an edit of `compact-live-view.md`.

## Left for the orchestrator

`AgentSession.userId` and `userName` are still in the SDK type, and the Agents page reads them to group sessions by person. No server read fills them on a session: the old view set them only inside its own projection. This was so before this phase. It needs an Issue if the grouping is meant to work.
