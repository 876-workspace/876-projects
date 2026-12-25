# Agent context, repeated reports and catalog data

Issues: PROJ-1281, PROJ-1282, PROJ-1283, PROJ-1284, PROJ-1290, PROJ-1291, PROJ-1292.

## Summary

Complete. A session with no Issue answers inside its schema and says which session is running. Detail context stays within 40,000 characters and names the phase Issue. One unchanged final report is one report and one notice. The catalog sync accepts the Grok Build model id the bundled data does not have, and it names a bad database address before it connects.

## Changes

### Context of a session without an Issue

The failing answer was `context.execution` for a session on the standing no-Issue record. That record returns `issue: null` plus `projectId` and `unplanned`. The declared schema required an Issue object and did not declare those two fields, so `mcp/src/tool-output.ts` rejected the whole call with "The tool returned a response that did not match its declared schema". This tree already contained the schema change when this session continued, so the mismatch was not replayed against a live build from before the fix. The tests below still cover it.

`executionContextOutputSchema` now allows a null Issue and declares `projectId` and `unplanned`. The assignment text names the execution id, says "No Issue assigned." when the Issue is the standing record, and says "Brief: none assigned" when there is no Brief. A schema failure logs only the field path and drops the assignment section. The other context sections still return. A refused Brief still ends the call.

### Size and Issue of the context

Detail view is capped at 40,000 characters for the text and for the structured content. The Brief's own text is kept first and is never cut below 25,000 characters. A cut section ends with the `projects_read` call that continues it. `projects_read` of a Brief returns the body in parts of 30,000 characters, with a numeric cursor.

`resolveBriefIssueId` is the one order: the first live Issue of the phase, then the Issue the caller named, then the Issue of the Brief's own Run, then the given Run's Issue. Brief context, `assignedIssueId`, claims and status changes of a launch all use it. A phase with several Issues lists every live one, and the first is marked assigned. `createDelegation` always asks this function, so a phase Issue wins even when the launcher passed another Issue.

### Allowed fields in an error

An unknown field on a plain or strict object lists every field the operation's schema allows. Where the schema has `q`, the list names it `q (search field)`. The check runs after input normalization, so a key Zod would have stripped still appears in the error. Loose objects and an explicit strip still keep unknown keys. The operation registry uses the same message when the issues carry Zod codes. `issue.list` with `{"query":"..."}` names `query` as unknown and points at `q`.

### One notice for one final report

The worker filed again because the tool told it to. The `execution.report` description said to fix a contract gap "with a new submission if it matters". The contract check also counted a verification table's header row as a check, so a finished report still came back with findings. Those findings read like a refusal. Dedup is `report:<id>` in the notice service, and each filing created a new report, so the parent got one notice per filing. This was not a timeout retry and not a refused field on the report body.

The description no longer says to submit again. The header row above a table rule is not a check. A final report whose content equals the current one returns that report: no new row, no notice, and the Issue is not advanced again. The compare is the existing field-by-field check, including artifact metadata. A recovery report stays separate from a normal final report. The same `sourceRef` still returns that report. A changed final report supersedes the earlier one and sends one notice whose text is "updated its final report". Concurrent filings take the report-write lock. The saved answer says: "The report is saved. Nothing more has to be filed."

### A Grok model the bundled data lacks

`grok-4.7-build-fast` stays, because Grok Build lists it. models.dev has no such model, so the bundled snapshot was not refreshed and no price or limit was invented. The binding uses model key `grok-4.7`, which is in the snapshot, and raw identifier `grok-4.7-build-fast`, the same shape as a tool-only alias. Catalog sync accepts it and does not record it as waiting for a model. `seed-bindings.test.ts` still requires every seed model key to be in the snapshot, and it passes.

### Database settings of the catalog sync

`pnpm ai-catalog:sync` reads only `PROJECTS_DATABASE_URL`. Before it imports the database client it checks the address and prints what is missing or wrong. The messages name `PROJECTS_DATABASE_URL` and never include the address. A remote address must have `schema` and `sslmode`. A loopback address may omit them, which is how the API tests connect. An unparseable address, a non-postgres scheme, a schema that is not an identifier, an unknown `sslmode`, and `verify-ca` without `sslrootcert` are named the same way.

The API pool and the sync script both use `databasePoolConfig`. When `schema` is a safe identifier it is passed to Prisma and as `search_path`. For `sslmode` `prefer`, `require`, or `verify-ca` with a root certificate, the connection string gains `uselibpqcompat=true`, because current node-pg otherwise treats those modes as verify-full (P1011). The string is appended in place. The pool `ssl` option is not set, because the parser overwrites it. There is no second variable name.

## Changed files

- `apps/api/src/db/connection.ts` — shared address check and pool settings. New.
- `apps/api/src/db/connection.test.ts` — problems, pool settings, and the sync script exiting before it connects. New.
- `apps/api/src/db/index.ts` — the API pool uses `databasePoolConfig`.
- `apps/api/src/scripts/sync-ai-catalog.ts` — checks the address, then loads the database modules.
- `apps/api/src/modules/delivery/delivery.brief-issue.ts` — the one Issue order. New.
- `apps/api/src/modules/delivery/delivery.context-service.ts` — Brief context uses that order and lists every phase Issue.
- `apps/api/src/modules/delivery/delivery.execution-service.ts` — launch assignment, claims and status use that order.
- `apps/api/src/modules/delivery/delivery.managed-delegation-service.ts` — a launch always resolves the Issue, including when the caller named one.
- `apps/api/src/modules/delivery/delivery.repository.ts` — child execution stores `assignedIssueId`.
- `apps/api/src/modules/delivery/delivery.report-service.ts` — the same final content returns the current report; changed content replaces it.
- `apps/api/src/modules/delivery/delivery.report-repository.ts` — `currentFinal()` for that compare.
- `apps/api/src/modules/delivery/delivery.notice-service.ts` — a replacement notice says "updated its final report".
- `apps/api/src/modules/delivery/__tests__/delivery.brief-context.test.ts` — a phase with two Issues lists both, first assigned.
- `apps/api/src/modules/delivery/__tests__/delivery.brief-snapshots.test.ts` — launch fixture follows the new Issue resolution.
- `apps/api/src/modules/delivery/__tests__/delivery.delegation.test.ts` — same.
- `apps/api/src/modules/delivery/__tests__/delivery.one-brief.test.ts` — same.
- `apps/api/src/modules/delivery/__tests__/delivery.managed-delegation-service.test.ts` — phase Issue wins over a named Issue.
- `apps/api/src/modules/delivery/__tests__/delivery.report-service.test.ts` — one report and one notice when the same final is sent again; a change replaces it.
- `apps/api/src/modules/delivery/__tests__/delivery.reports.integration.test.ts` — three concurrent filings of the same final.
- `apps/api/src/modules/ai-catalog/__tests__/ai-catalog.seed.test.ts` — sync accepts `grok-4.7-build-fast` against `grok-4.7`.
- `apps/api/src/modules/ai-catalog/__tests__/seed-bindings.test.ts` — unchanged. Still requires every seed model key in the snapshot.
- `mcp/src/schemas.ts` — execution context allows a null Issue and declares `projectId` and `unplanned`.
- `mcp/src/handlers.ts` — a saved final report says it is saved and that nothing more has to be filed.
- `mcp/src/handlers.delivery.test.ts` — no Issue, Issue only, a Brief, and an ended session, plus the saved sentence.
- `mcp/src/tool-definitions.ts` — drops the instruction to file a new submission.
- `mcp/src/tool-output.ts` — logs the failing field path and not its value.
- `mcp/src/tool-output.test.ts` — the log line names the path.
- `mcp/src/gateway/context.ts` — a schema failure keeps the other sections; an unplanned session does not load the standing Run.
- `mcp/src/gateway/context-sections.ts` — detail budget 40,000 and Brief floor 25,000.
- `mcp/src/gateway/context.test.ts` — detail cap, schema failure, and the no-Issue session.
- `mcp/src/gateway/read.ts` — Brief body parts of 30,000 characters.
- `mcp/src/gateway/read.test.ts` — the part cursor.
- `mcp/src/lenient.ts` — unknown-field errors list the allowed fields and name `q` as the search field.
- `mcp/src/lenient.test.ts` — every list operation, and `query` on Issues.
- `mcp/src/operations/registry.ts` — registry validation uses that same allowed-field message.
- `mcp/src/agent-session-tools.ts` — `session.list` is strict so an unknown filter is not dropped.
- `mcp/src/reconciliation-candidate-tools.ts` — list input is strict.
- `mcp/src/runtime-timeline-tools.ts` — execution input is strict.
- `sdk/src/ai-catalog/seed/harness-models.ts` — `grok-4.7-build-fast` binds to model `grok-4.7`.
- `sdk/src/ai-catalog/seed/seed.test.ts` — the tool id and the catalog model key are both asserted.
- `sdk/src/guidance/contracts.ts` — a table header row is not counted as a verification check.
- `plans/low-friction-agent-launches/reports/14-agent-context-repeated-reports-and-catalog-data.md` — this report.

`mcp/src/gateway/projection.ts`, `mcp/src/operations/catalog.ts` and `apps/api/src/modules/delivery/delivery.phase-context.ts` needed no edit. The bundled models.dev snapshot was not refreshed.

## Verification

| Check | Result | Observation |
| --- | --- | --- |
| `cd sdk && pnpm exec vitest run src/ai-catalog/seed/seed.test.ts src/guidance/contracts.test.ts` | 2 files, 42 tests, exit 0 | observed |
| `cd apps/api && pnpm exec vitest run src/db/connection.test.ts src/modules/ai-catalog/__tests__/ai-catalog.seed.test.ts src/modules/ai-catalog/__tests__/seed-bindings.test.ts src/modules/delivery/__tests__/delivery.brief-context.test.ts src/modules/delivery/__tests__/delivery.managed-delegation-service.test.ts src/modules/delivery/__tests__/delivery.report-service.test.ts src/modules/delivery/__tests__/delivery.brief-snapshots.test.ts src/modules/delivery/__tests__/delivery.delegation.test.ts src/modules/delivery/__tests__/delivery.one-brief.test.ts src/modules/delivery/__tests__/delivery.notices.test.ts` | 10 files, 246 tests, exit 0 | observed |
| `cd apps/api && pnpm exec vitest run src/modules/delivery/__tests__/delivery.report-repository.test.ts` | 9 tests, exit 0 | observed |
| `cd mcp && pnpm exec vitest run src/lenient.test.ts src/operations/registry.test.ts src/handlers.delivery.test.ts src/gateway/context.test.ts src/gateway/read.test.ts src/tool-output.test.ts` | 6 files, 130 tests, exit 0 | observed |
| `cd apps/api && pnpm exec vitest run --config vitest.delivery-db.config.ts src/modules/delivery/__tests__/delivery.reports.integration.test.ts -t "keeps one report and one notice"` | 1 passed, 14 skipped, exit 0. Three concurrent filings of the same body: one report id, one notice. A later changed body supersedes and the second notice contains "updated its final report". Postgres on 127.0.0.1:55438. | observed |
| `cd mcp && NODE_OPTIONS=--max-old-space-size=4096 pnpm exec tsc --noEmit` | exit 0 | observed |
| `cd sdk && NODE_OPTIONS=--max-old-space-size=4096 pnpm exec tsc --noEmit` | exit 0 | observed |
| `cd apps/api && NODE_OPTIONS=--max-old-space-size=4096 pnpm exec tsc --noEmit` | heap limit near 4042 MB, exit 1, twice (once beside the other typechecks, once alone) | observed |
| `cd apps/api && NODE_OPTIONS=--max-old-space-size=8192 pnpm exec tsc --noEmit` | exit 0 in 151s | observed |
| Prettier on the files edited in this session, then ESLint from `apps/api`, `mcp` and `sdk` on the touched files | exit 0. ESLint warnings were about the pages directory and `NO_COLOR`, not these files. | observed |
| `projects_workflow` name `docs.check` on the 41 changed paths, project `prj_f4f272425dce430a897ec4d3ba6520fc`, run `imprun_01a2aa7f34f57717a8eb35415d769d26` | First call: contract 4 open, behaviour 0, informational 3. Second call with three no-impact reasons: contract 4 open, informational 0, 3 no-impact. Exit through the tool, no rejection of those reasons. | observed |

## Deviations

- `sdk/src/guidance/contracts.ts` is outside the Brief's path list. A verification table's header row, the row immediately above the separator, was counted as a check. That produced findings on a complete report, which is part of why the worker filed again. The separator and that header row are now excluded. Runtime behaviour of reports is unchanged apart from which lines count as checks.
- `mcp/src/operations/registry.ts`, `mcp/src/handlers.ts`, `mcp/src/tool-definitions.ts`, `mcp/src/schemas.ts`, `mcp/src/agent-session-tools.ts`, `mcp/src/reconciliation-candidate-tools.ts` and `mcp/src/runtime-timeline-tools.ts` are outside the listed paths. They are the places the schema, the saved sentence, the resubmit instruction and the unknown-field message actually live. `catalog.ts` only names the operations.
- `apps/api/src/db/connection.ts`, `apps/api/src/db/index.ts` and `delivery.brief-issue.ts` are new or outside the listed paths so the sync script and the API share one connection builder, and so context and launch share one Issue order. The Brief asked for both.
- An untracked local debug config, `apps/api/vitest.zz-lfl14.config.ts`, hardcoded a database URL and a subset of integration tests. It was deleted. It was never a deliverable and is not restored.
- The required API typecheck heap of 4096 MB ran out of memory on this machine. The same command with 8192 MB passed. That is a heap limit, not a type error.
- The original schema mismatch was not replayed against a build from before this change. The comparison is the no-Issue payload (`issue: null`, `projectId`, `unplanned`) against the schema that required an Issue object and omitted those fields.

## Known limitations

- models.dev still has no `grok-4.7-build-fast` row. The binding points at `grok-4.7` until a snapshot refresh can add the real model. No price or context limit was invented.
- A remote `PROJECTS_DATABASE_URL` without `schema` or `sslmode` stops the sync script before connect. A loopback address without those parameters still connects, matching the API.
- `verify-ca` without `sslrootcert` is reported and does not get `uselibpqcompat`, because parsing that mode without a root certificate throws.
- The same-content return compares kind, title, summary, body, status, result and artifact metadata. A recovery final is not collapsed into a normal final. An early return does not advance Issues again.
- The sentence "The report is saved. Nothing more has to be filed." is added by the MCP handler. It is not stored in the report body.
- Detail context can still omit later sections once the Brief has kept its 25,000-character floor inside the 40,000-character total. The omitted part is named as a `projects_read` call.
- docs.check still lists four contract pages. `mcp/src/handlers.ts` matches the HTTP-route filename rule, and this phase added no HTTP route, so an endpoint page would be false. The API, MCP and SDK overview pages span those packages. Other phases are editing the same packages, and overviews belong to the orchestrator. No-impact is rejected for contracts. The draft "Keep the AI catalog current" (`dpg_01a29a856625762094bf335c9e16d466`) is unpublished and stale for the sync script and the harness seed.
