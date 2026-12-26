# Command line and MCP live reads written

## Summary

`eight76 live` and `session.live` now read the live records one level at a time through `projects.live`, as short text or as the list object of the API. The changed tests pass. The old nested shape and its route are not removed, because this phase was built beside the API phase. Typecheck: not run, the orchestrator runs it (see Verification). Nothing was tried against a real API, and nothing is committed.

## Changes

- `sdk/src/live-text.ts` writes one line for each orchestrator, agent, todo and changed record. The first level of the 6 orchestrators of the plan's example is 1,354 characters.
- `eight76 live [<id>]` asks for orchestrators, an orchestrator's agents, or todos, and falls back to todos when the id is not an orchestrator's.
- `session.live` takes the inputs of the Brief, refuses those that do not fit together with a message that names both, and returns the list object as `structuredContent`.
- `.changeset/compact-live-view.md` says what is true now, with all four packages as minor.

## Changed files

- `sdk/src/live-text.ts` and `live-text.test.ts` (new)
- `sdk/src/index.ts` (one export line, which Phase 6 may also touch)
- `cli/src/live-command.ts`, `live-command.test.ts`, `cli.ts`, `cli/README.md`
- `mcp/src/agent-session-tools.ts`, `agent-session-tools.test.ts`
- `mcp/src/gateway/read.ts`
- `.changeset/compact-live-view.md`

## Verification

| Check | Result |
| --- | --- |
| `vitest run --maxWorkers=1`, SDK: `live-text`, `boundaries`, `client`, `live-view` | 33 passed |
| `vitest run --maxWorkers=1`, command line: `live-command` | 9 passed |
| `vitest run --maxWorkers=1`, MCP: `agent-session-tools`, `operations/registry`, `gateway` | 294 passed, 3 expected failures |
| ESLint on the changed source and test files of `sdk`, `cli` and `mcp`, except `sdk/src/index.ts` and `cli/src/cli.ts` | No errors, one warning on an unused `_children` that this phase did not add |
| Typecheck of `@876/projects`, `@876/agent-runtime` and `@876/projects-mcp` | Passed on hz-main, before the instruction to run no more typechecks there |
| Typecheck of `@876/projects-api` | Not run, the orchestrator runs it |

The API typecheck was started and never finished: it ran out of heap at 3.5 GB, then failed on a missing Prisma client, then was stopped for memory. The Prisma client was generated in `apps/api/src/db/generated`, which Git ignores.

## Deviations

- The list of changes with `has_more` ends with "More changed than the limit: read the list again.", not "continue after", because changes take no `starting_after`.
- `mcp/src/gateway/read.ts` changed in two places. `session.live` keeps its own text in the summary view, and `projects_read` offers no cursor for an answer to `since`.
- Without `--todos`, `--state`, `--after` and `--expand` are refused for an agent's id. `--todos --after <id>` pages todos, and the usage says so.
- The level 1 filters are refused together with an id, so that none is silently dropped.
- Titles of todos are cut to 48 characters, as other titles are.
- A queued agent with a reason shows only the reason in the brackets.
- `--expand` and `expand` take paths as a list request of the API writes them, such as `data.issue`.
- `project` takes a Project id, not a key, because the API matches ids.

## Left for the orchestrator

- Remove what "Built beside the API phase" keeps: `sdk/src/live-view.ts` and its test, `liveAgentSchema`, `agentSessions.live`, the old route, controller and schema, then rename `LiveAgentRecord` to `LiveAgent` and move `ownerOf` and `nameOwners`.
- The Phase 3 tests were not in this branch, so their counterparts are not named. These cases of `agent-session.live.test.ts` each need one:
  - a member gets their own orchestrators and workers by default
  - another's and an unowned agent's machine, account and runtime are left out of a member's team view
  - an organization admin and a service credential see every machine and account
  - the creator of a Run is not taken as the owner of a session on it
  - agents in Projects the viewer cannot read are left out
  - every running agent is kept past the session list limit
  - a query the route does not know is refused
