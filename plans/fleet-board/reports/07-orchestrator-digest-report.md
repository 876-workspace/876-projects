# Report 07: orchestrator fleet digest with cursor

Brief: `plans/fleet-board/briefs/07-orchestrator-digest.md`. Built on the committed phases. Nothing committed, pushed, deployed or migrated. No migration file: the digest reads existing endpoints. No new MCP tools and no model turns; the only wait loop is the CLI process `eight76 wait --fleet`.

`fix/session-identity-and-cli-hangs` is merged (`2a06df9f`, in this branch), so the MCP and `cli/src/integration/*` wiring is done here.

## What changed

- Digest core, `sdk/src/fleet-digest.ts`: `buildFleetDigest`, `fleetDigestFor` (cursor), `cursorOf`, `detectFleetEvents`, `placementLine`, `readFleetDigest`, `readPlacement`. Exported from `sdk/src/index.ts:9`. Body is at most 14 lines plus a revision line, so the section is 15. One line per machine (state, running and waiting requests, free memory), one `Accounts:` line, up to 5 claims (the caller's projects, plus any claim whose scope overlaps the caller's paths), up to 3 of the caller's own queued requests, and a count of others'. The revision hashes stable values only (memory in whole GB, quota in 10% steps, no ages), so drift and time do not move it. The fleet is read first; if it fails nothing else is read.
- `projects_context`, `mcp/src/gateway/context.ts`: new `fleet` input (the revision) and a `## Fleet` section, for non-workers. Same revision returns `No relevant changes`; a known older revision returns `+`/`-` lines only; an unknown revision returns a fresh full digest. The process keeps the last 16 digests to answer with changes. Passing `fleet` returns the section even with `include` narrowed. Schema fixture updated: `mcp/src/__fixtures__/tool-surface.json`.
- Shared read: `mcp/src/fleet.ts` `createFleetReader` (quota and digest use one fleet read), wired in `mcp/src/server.ts`, `gateway/index.ts`, `gateway/tool-definition.ts`.
- `delegate.start` result: `mcp/src/delegate-tools.ts` adds a placement line ("Placed on hz-main (running)" or "Waiting on hz-main: MEMORY_PRESSURE (...)", falling back to the daemon's `queuedReason`), also in structured `placement`.
- Hooks: `cli/src/integration/hook-run.ts` `fleetDigestText`, `isRootSession`, `FLEET_CHECK_MS`. Full digest at session start of a root session (not a worker or sub-agent); on prompt (Claude Code, Gemini) only when the revision moved, re-read at most every 60 s, and notices take the turn first. Cursor stored in session state (`sdk/src/agent-session-state.ts` `fleet`). `HookSessionApi.fleetDigest` in `hook-client.ts`.
- CLI: `eight76 fleet status`, `fleet board` and `usage snapshot` read the server (every machine and account the caller may see) by default and `--local` reads this machine (`cli/src/daemon/fleet-command.ts`, `usage-command.ts`). Unreachable server prints one line and falls back to local. `eight76 wait --fleet [--on claim|execution|account|machine] [--timeout]` in `cli/src/fleet-wait.ts` (wired in `cli.ts`) wakes once on `claim.started/released`, `account.quotaExhausted`, `machine.offline`, `execution.admitted/blocked`. Routine samples never wake it. The existing `eight76 wait <executionId>` still delivers `execution.*` terminal events.

## Tests added or changed

- `sdk/src/fleet-digest.test.ts` (14): budget (normal digest under 300 tokens and 15 lines, unchanged check-in is one line, memory drift keeps the revision), cursor (changes only, gone entries, unknown cursor gives fresh digest), permissions (only server-returned claims, others only as a count, path overlap), events, placement.
- `mcp/src/gateway/context.test.ts` (+2): revision, one-line repeat, fresh digest for unknown revision, one shared fleet read, never given to a worker.
- `cli/src/fleet-wait.test.ts` (3), `cli/src/integration/hook-fleet.test.ts` (3), `cli/src/daemon/fleet-command.test.ts` (+2; existing three `status` tests now pass `--local`, since plain `status` now reads the server).

## Checks (one at a time, `--maxWorkers=1`)

- `cd sdk && npx vitest run --maxWorkers=1 src/fleet-digest.test.ts`: 14 passed.
- `cd mcp && npx vitest run --maxWorkers=1 src/gateway/context.test.ts`: 19 passed. `src/delegate-tools.test.ts src/fleet.test.ts src/gateway/definitions.test.ts src/gateway/describe.test.ts`: 45 passed (after the fixture update; definitions failed before it).
- `cd cli && npx vitest run --maxWorkers=1 src/fleet-wait.test.ts src/integration/hook-fleet.test.ts src/daemon/fleet-command.test.ts`: 18 passed. `src/daemon/usage-snapshot.test.ts src/cli.test.ts src/integration/hook-lineage.test.ts src/integration/integration.test.ts`: 116 passed.
- `NODE_OPTIONS=--max-old-space-size=2560 npx tsc --noEmit` in `mcp` and `cli` (run directly; 3.4 GB was available, below the 4.5 GB threshold): errors only in files this change does not touch (`delegations.test.ts`, `engine.ts:3348`, `proc-scan.ts`, `root-sandbox.test.ts`, `hook-lineage.test.ts`, `agent-session-tools.ts`, `delegation-access-tools.test.ts`); none in changed files. `eight76 heavy --class check` timed out enqueuing (its build is stale), so I did not use it.
- Not run: `sdk` and `apps/api` typechecks (out of memory on this host), full suites, `delegate-tools` placement has no dedicated test.

## Not done / for the orchestrator

- No per-machine slot cap appears in the digest: the server does not report `maxWorkers`, so the line shows running and waiting requests plus free memory.
- Claims are matched to the caller by Project id. A caller whose project is known only as a key (from `.876/project.json`) sees claims only through path overlap.
- The hook cursor and the MCP process cursor are separate; the hook always shows the full digest at session start.
- Rebuild `eight76` and the 876 MCP from `main` after merge (builds report stale).
- Review the full diff, including `hook-run.ts`, before committing.
