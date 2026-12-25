# Harness and activity of every session

## Objective

Every session names its tool and model, its activity reaches the live view, and the fleet board counts every worker.

## Scope

- `sdk/src/agent-lineage.ts`, `sdk/src/execution-requests.ts`, `sdk/src/types/agent-sessions.ts`, `sdk/src/ai-catalog/seed/harnesses/`
- `mcp/src/client-identity.ts`, `mcp/src/agent-session-tools.ts`, `mcp/src/work-session.ts`
- `cli/src/harness.ts`, `cli/src/integration/hook-*.ts`, `cli/src/integration/setup.ts`
- `cli/src/daemon/engine.ts`, `heartbeat.ts`, `outbox.ts`, `fleet-command.ts`, `taps/`
- `apps/api/src/modules/agent-sessions/`, `apps/api/src/modules/runtime/`, `apps/api/src/modules/execution-requests/`, and one migration
- The tests beside these files

Read `../plan.md` and `../decisions/D06-names-of-coding-tools.md` first.

## Requirements

### 1. Fleet board updates

`admissionContext` in `cli/src/daemon/engine.ts` pushes each entry of `externalBoardWorkers` into `live` unchanged. Those entries come from Rex and carry `executionId`. The schema of `live` in `sdk/src/execution-requests.ts` is strict and allows `key`, `pid` and `startTime`, so the API refuses the whole update and the board shows no running workers.

- Build each `live` entry from the three allowed fields.
- Parse the request with `claimExecutionRequestSchema` in the test of `admissionContext`, with a Rex worker present.
- Find every other place where the daemon sends an object it did not build to a strict schema, and build that object too. List them in the report.
- `eight76 fleet board` counts these workers as running on their machine and shows the Issue of each.

- The board shows the parent that the API has now. In `cli/src/daemon/engine.ts` a known entry takes over `parentExecutionId` only when it had none, so after a move the daemon goes on sending the old parent. Take over a changed parent from the server, also when it becomes empty, and update the parent on the open execution request in the same transaction as the move in the API. Test a worker that is moved while it runs and while it is queued.

### 2. One list of tools and one name for each

- One function in the SDK returns the catalog key for a launch name, catalog key, binary or MCP client name, in any case and with any separators. Reuse the name matching that `launchHarnessId` in `cli/src/harness.ts` already does; move it to the SDK if the API needs it.
- `HarnessKey`, `harnesses`, `binaryNames`, `harnessFromEnv`, `matchHarnessProcess`, the `mapped ===` checks and the arrays in `mcp/src/agent-session-tools.ts` repeat a list of six tools. Derive all of them from the launch profiles, so that a tool with a profile is recognised from its process everywhere. Grok, Kilo, Cline, Muse and Copilot are the ones to test.
- Add an environment variable to `harnessFromEnv` only when the tool's documentation or source shows that it sets it. Cite the source in a comment.
- The API stores the catalog key whenever a session, execution or binding names a tool. An unknown name is kept as given, in lower case.
- A migration rewrites stored names that have a catalog key: `claude` to `claude-code`, `grok` to `grok-build`, and the others in the table. Find every column that stores one. Leave session references alone.

### 3. A session without a tool

Phase 1 removes the parent sessions that have no conversation. For the rest:

- When a worker reports its tool, model or version, fill what the session lacks. A reported value never replaces an observed one.
- A launch that fails before a tool is chosen stores the tool that was asked for, if any.
- The live view shows "Not started" for a launch that failed before a tool was chosen, instead of "Unknown harness".

### 4. OpenCode

- Read the plugin documentation of OpenCode 1.x and 2.x at opencode.ai/docs/plugins and, if needed, the source on GitHub. Write in the report which events and hooks each version sends, with links.
- Make `opencodePluginSource` work with both, or generate one per installed version when they cannot share a file. It must send the session's id, the model (for example a DeepSeek model with its provider), and the end of the session.
- `eight76 setup` and `eight76 doctor` look in both `plugin/` and `plugins/`. Setup keeps one managed file in the folder that version reads and removes the older managed copy, which starts with the "Managed by" line or runs `npx -y eight76`. It never removes a file it did not write.
- When the MCP server is started by OpenCode, its client name alone is enough to name the tool.
- Test against recorded events for each version. Without network access to the documentation, say so in the report and leave the version you could not check unchanged.

### 5. Activity that is refused

`apps/api/src/modules/runtime/runtime.ingest.service.ts` refuses a batch when an event's `projectId` differs from the session's binding or observer. `runtime.binding.service.ts` refuses a new binding for the same reason. A likely cause is a session that begins in one project and then takes an Issue in another. A second is the tool name, which must equal the observer's.

- Prove the cause with a failing test first. If it is another one, fix that and say so.
- When a session moves to another project through the authorised session update, its binding and its observer move too. Events from before and after the move are both accepted for that session.
- An event for a session, execution or project the caller has no right to is still refused. Keep those tests.
- When an observer has stopped, the daemon registers a new one while the process is alive, and drops the old observer's events once, with one log line for all of them.

### 6. Progress and stalled

- `progressStatus` in `agent-session.mapper.ts` also counts the newest runtime event, tool use or hook activity. A session whose tool has no observer reads `unknown`, never `no_progress`, and its files read as unknown instead of 0.
- A managed worker must not read as stalled between heartbeats. The daemon sends the process heartbeat every 5 minutes and the API calls it stale after 3. Make the stale limit follow from the heartbeat interval in one shared constant: 2 missed beats plus 1 minute. Do not send heartbeats more often, because request volume was cut on purpose.

## Constraints

- No second list of tools, no compatibility paths, no version fields.
- Never send prompts, file contents or full commands. Follow what the plugin already filters.

## Out of scope

The design of the live view, and adding tools to the catalog.

## Verification

- `vitest run` on every test file you change and the existing tests of every file you change.
- Typecheck of `sdk`, `cli`, `mcp`, `apps/api`, and of the web app if you touch it.
- The migration runs on an empty database and on one with old names.

## Deliverables

The code, the tests, the migration and `plans/low-friction-agent-launches/reports/02-harness-and-activity-of-every-session.md`.
