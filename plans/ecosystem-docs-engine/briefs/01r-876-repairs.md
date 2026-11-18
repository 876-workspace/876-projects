# Phase 1r: Repair the 876 defects found while orchestrating this run

Role: implementer. Model: Gemini Hydrogen xhigh (investigate, then fix). Owns: `apps/api/src/modules/agent-sessions/**`, `apps/api/src/modules/delivery/delivery.runtime-service.ts`, `apps/api/src/modules/delivery/delivery.managed-delegation-service.ts`, `apps/api/src/modules/delivery/delivery.notice-service.ts`, `cli/src/daemon/index.ts`, `cli/src/daemon/machine-monitor.ts`, `cli/src/daemon/observer*.ts`, `cli/src/daemon/outbox*.ts`, `cli/src/doctor*.ts`, `mcp/src/agent-session-tools.ts`, `mcp/src/gateway/session*.ts`, and tests next to each.
Forbidden (Phase 2 owns them): `apps/api/src/modules/delivery/delivery.plan-import.ts`, `cli/src/cli.ts`, `cli/src/run-finalize*`, `cli/src/daemon/cleanup.ts`, `cli/src/daemon/engine*.ts`, `apps/api/prisma/**`.

The owner's rule: 876 tracking is mandatory; every defect below is fixed at its root, with a test. No workaround, no "proceed without 876".

## Defects (each observed 2026-11-18 on hz-main; fix every one)

1. **Failed launches hold worker slots.** A delegation whose runtime ends `startup_failed` or `lost` leaves its Execution `queued`, so `countOpenChildren` (`delivery.repository.ts`, read only) keeps counting it and new delegations fail with "would exceed the project limit: 3 workers at once". When the runtime status becomes `startup_failed` or `lost` before the Execution ran, move the Execution to a terminal status (`failed` for startup_failed, `interrupted` for lost) in `delivery.runtime-service.ts`. Add a test.
2. **Orchestrator session ended while alive.** Session `agex_9659ce2d…` (an orchestrator with no process observer) was reported `agent-sessions/ended` right after a child's `startup_failed` crash notice ("876-ended: crash account=agy4-sonnet"). Find what ended the parent (notice service, crash handling or stale-session sweep) and make a child's crash never end its parent. Add a test.
3. **`projects_session start` with only `issue`** fails with `agent-sessions/project-required`; the Issue's project must be used. With `issue` and `project`, it created a second Run on PROJ-250 (`imprun_1d251c7e…`) instead of joining the Issue's active Run (`imprun_4c197558…`). Join the active Run when the Issue has one. Tests for both.
4. **`projects_session update` returns 76-87 KB** (the whole session with every child and task). Return a compact result: session id, stage, task counts, open children (id, state, brief key), notices. Detail stays available through `projects_read`. Test the size bound (under 4 KB for 20 children).
5. **`projects_read resource session action list` with `filter.parentId`** returned `{}` and later `[]` while children existed. Make the parent filter return that parent's children, ended ones included when asked. Test.
6. **`eight76 daemon stop` leaves the process running**: it removes the socket ("daemon is not running") but the old process stays (seen with pid 2711193), and `start` then runs a second daemon. Stop must signal the process, wait for exit (bounded), and report what it did; start must refuse while another daemon process is alive. Test.
7. **Observer registration spam**: "observer registration failed for 786541:12705823: projects/invalid-request" every 3 s for a `claude … rc` (remote-control) process. Find why the API rejects it, fix the request or stop retrying a permanent 4xx (back off, then give up and log once). Test.
8. **Outbox drop**: "dropping outbox entry bind:agex_0e68…: projects/invalid-request". Find the invalid field and fix the payload. Test.
9. **`eight76 doctor` "mcp build behind origin/main"** when the built commit contains origin/main (built from a feature branch that merged main). Compare ancestry (`git merge-base --is-ancestor`), not equality. Test.

## Proof
For each defect: the root cause in one sentence, the fix, the test name, and `pnpm vitest run <test files>` output. Then `pnpm tsc --noEmit` for `apps/api`, `cli` and `mcp`. Never commit.

## Second batch (Brief 1r-2, after 1r)

10. **Orchestrator presence in Claude Code cloud sessions**: a session started with `projects_session start` shows `state: stalled`, `processHeartbeatAt` frozen at start, and `identity.harness/model` null. The MCP server knows its client (claude-code) and model; record them, and count MCP calls as activity so a working orchestrator is never `stalled`.
11. **Children missing from the parent**: workers launched with `PROJECTS_PARENT_EXECUTION_ID=<session>` `eight76 delegate …` do not appear in that session's `children` (empty list) though the server counts them for the limit. Make the session view and the counter use the same relation.
12. **`projects_session update` with `tasks`** that include `workerExecutionIds` fails with a bare `projects/invalid-request` and no field. Accept valid child ids; when a value is invalid, name the field and the reason.
13. **Generic errors**: `projects/invalid-request` "The request could not be processed" with no field appears in session update, observer registration and outbox binds. Every 4xx from these routes names the failing field.
14. **Model aliases rejected**: preflight rejects `claude --model sonnet` ("claude has no model \"sonnet\". Valid models: claude-sonnet-5-5, claude-opus-5-5") though Claude Code accepts the alias; a profile created with an alias fails at launch with `startup_failed` and an empty CLI result. Accept a harness's documented aliases (sonnet, opus, haiku for claude) by resolving them before the check, and make `eight76 profiles add` validate the model at creation so the error appears there.
15. **`eight76 delegate` prints nothing on a preflight refusal** when `--json` output is piped through a filter: the refusal is `{"ok": false, "code": …, "error": …}` with no `summary`. Print a one-line error to stderr as well, and exit non-zero (it exits 1 today; keep that).
(Done by the orchestrator, not yours: Grok MCP server name `projects876` in `eight76 setup`; MCP `delegate.start` timeout.)
