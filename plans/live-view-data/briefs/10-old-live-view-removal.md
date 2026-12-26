# Removal of the old live view

## Objective

The old live view shape and its route are gone, and the types have their final names. Every caller reads the live records.

You run on hz-main in `/root/wt/lv-10`, as a sub-agent. Read `../guidance/02-worker-setup.md`: no 876 session, no typecheck, test files one at a time with `--maxWorkers=1`.

## Scope

- `sdk/src`
- `cli/src`
- `mcp/src`
- `apps/api/src/modules/agent-sessions`
- `apps/api/src/http`
- `src`
- `.changeset`

`modules/home-dashboard`, `my-work` and their neighbours are held by Phase 9: leave them.

## Requirements

1. Remove `sdk/src/live-view.ts` and its test, `liveAgentSchema` and `agentSessions.live` in `sdk/src/resources/agent-sessions.ts`, the route `GET /delivery/agent-sessions/live`, its controller, schema and service code, and their tests. `LiveScope` stays, from `sdk/src/types/live-records.ts`.
2. Keep what the live records use from `agent-session.live.ts` (`nameOwners`), and move it to the file where it belongs. Delete the file when it is empty.
3. Rename `LiveAgentRecord` to `LiveAgent` everywhere: SDK, API, command line, MCP and web.
4. The report `../reports/05-command-line-and-mcp.md` lists seven old API test cases. Find the counterpart of each in the tests of the live records, name it in your report, and write the ones that are missing.
5. `git grep` finds no `agent-sessions/live`, `formatLiveLines`, `liveAgentSchema` or `LiveAgentRecord` outside `plans` and changesets. Look also in `cli/README.md`, `mcp` descriptions, `.agents` and `apps/api/README.md`.
6. An installed older command line calls the removed route and gets "not found". Say in the changeset that machines have to update their tools.

## Verification

The changed test files in the SDK, command line, MCP, web and API. Report: `../reports/10-old-live-view-removal.md`, with the typechecks as not run.
