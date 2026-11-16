# Phase 3b report: register operations under their ids; convert the MCP tests

Branch `feature/mcp-tool-surface`. Nothing committed, `mcp/dist` not built. Done in the same run as 3a, without agy workers.

## What changed

- `scripts/agent-tools/rename-operations.mjs` (new): reads `__fixtures__/legacy-operation-map.json` (ids for `cli:` entries come from the `legacy` fields of `catalog.ts`). It rewrites a legacy name where it names a tool: a string literal that is exactly the name (`registerTool('x'`, `name: 'x'`, `callTool('x'`, `name === 'x'`, array/Set entries), an unquoted object key at the start of a line in the tables keyed by tool name and in tests, and `MCP_TOOL_POLICY.x`/`TOOL_FEATURES.x`. The ambiguous word `delegate` is rewritten only as a `registerTool`/`callTool` first argument or after `name:`/`name ===`. It prints each leftover bare name for a hand edit. Run per file; `--check` writes nothing. It was run on every `mcp/src` source and test file except `operations/catalog.ts`, `registry.ts`, `registrar.ts` and the budget test (it also ran on `gateway/**`, which this phase does not own, because registered names changed there too).
- `mcp/src/operations/catalog.ts` is re-keyed by operation id: `{ [id]: { route, effect, cli?, refParam?, legacy } }`. Generated: `scripts/agent-tools/inventory-to-catalog.mjs` emits it (`--check` passes), so the generator is part of this change.
- `registrar.ts`, the one allowed change: `if (known) return { entry: { ...known, id: name }, pack: false }` (the catalog is keyed by id now). The 3a tee deletion is the rest of that file's diff.
- Every `registerTool('<legacy>', …)` registers under its id. `MCP_TOOL_POLICY`, `TOOL_FEATURES`, the notice and card tables, live guidance, authorization switches and the session tools' schema/description tables are keyed by id. Hidden name logic updated: `issue-targets.ts` prefix regex (`issue_|run_tasks_|runs_|acceptance_criteria_` is now `issue[._]|run_task\.|run\.|acceptance_criteria\.`), `tool-authorization.ts` `startsWith('session_')` to `'session.'`, `card-delivery.ts` and `card-delivery.test.ts` `'delegate'` to `'delegate.start'`.
- Prose in tool modules that named other tools was rewritten with the guidance §7 table (and the general rule for tools the table does not list): `agent-session-tools.ts`, `tool-definitions.ts`, `schemas.ts`, `planning-tools.ts`, `discussions-tools.ts`, `docs-tool-text.ts`, `format.ts`, `handlers.ts`, `live-guidance.ts`, `vocabulary-instructions.ts`, `record-attachments-tools.ts` and others. The one text built with an escaped newline (`record-attachments-tools.ts`, the continuation call) was found by a separate scan.
- Tests converted: every MCP-client `callTool` of an operation became `callOperation(registry, id, args)` (or `callOperatorHandler` for `fleet.status` and `runtime_capabilities.get`, which are operator-only and refused by the registry). Files: `agent-session-tools`, `delegate-tools`, `guidance-tools`, `handlers.releases`, `planning-tools`, `review-tools`, `server`, `tool-authorization`, `research-workflow-tools`, `fleet`, `runtime-capabilities`, `protocol` (now uses gateway tools), `feature-policy` (now checks `projects_describe` and that no list-changed notification is sent), `tool-snapshot`, plus profile-based tests in `authorization`, `tool-policy`, `handlers.scoped-auth`, `docs-unit-tools` and the `*-tools` policy checks (rewritten with capabilities or principals).
- Deleted tests whose subject was a profile's tool list: the 59-tool surface budget, the worker-profile tool list, the orchestrator role unlocking planning tools through `tools/list_changed` (five tests), the explicit worker/minimal surface test, the release tool visibility per profile test, and the reader-profile authorization tests.
- `tracking-reminders.ts` deleted (see 3a). Pre-existing type errors fixed so typecheck is green: `format.test.ts` and `handlers.delivery.test.ts` fixtures gained `subjectType`/`subjectId`; `docsTier1Gate` removed from a policy fixture the sdk type no longer has.
- Outside Owns: `gateway/**` (names, six test files, `context.ts` one line), `scripts/agent-tools/inventory-to-catalog.mjs`, `mcp/src/operations/registry.test.ts` (it is under `mcp/src/**`).

## Decisions made

- Catalog order and ids: unique ids for the four context tools (3a report). Operator (`cli`) entries keep their derived ids (`label.create`, `fleet.status`, …).
- Dead output schemas (step 5): not applicable, because `withConformingOutput` still reads `outputSchema` (3a report). No `outputSchema` was removed.
- Tests that need a bound worker now use a delegation principal (`principal.role: 'worker'` with a grant) instead of a `worker` profile plus env grant variables, since D02 removes the profile. Where a test relied on the old `agent`/`worker` profile skipping the terminal-execution check, the test mocks `delivery.executions.retrieve` as running.
- `registry.dispatch` validation errors carry the input schema on the first failure per operation, so tests that called the tool through a client and expected one short line now check the first line and the `Input schema:` line.
- The `rename-operations.mjs` position rules are stricter than a global replace on purpose. Resource names that equal a legacy tool name (`issue_comment`, `access_request`, `execution_report`, `project_update`, `issue_development_link`, `review_quality`, `review_unreviewed`, `time_summary`, `initiative_update`) were first rewritten to ids inside gateway tests and fixed back by hand.
- `deployment.rollback` is operator-only, so `handlers.releases.test.ts` now asserts the registry's operator refusal (names `eight76 deploy rollback`) instead of the `deployments.promote` permission text; that permission check is unreachable through MCP.

## Checks

- `pnpm --dir mcp test` → `Test Files 95 passed (95)`, `Tests 878 passed (878)` → observed
- `pnpm --dir mcp typecheck` → exit 0, no errors → observed
- `pnpm --dir mcp exec eslint <every changed .ts file>` → 0 errors, 3 warnings in `format.ts` and `handlers.releases.ts`, both unchanged by me in those lines (unused `_`-prefixed variables) → observed
- `pnpm --dir mcp exec prettier --check <changed files>` → clean → observed
- `node scripts/agent-tools/inventory-to-catalog.mjs --check` → catalog fresh → observed
- `pnpm --dir sdk exec vitest run src/guidance` → 7 files, 97 tests passed → observed
- Step 6 check, `rg -n -w -f <legacy names> mcp/src`, outside `__fixtures__/legacy-operation-map.json`, `legacy-tools.json`, `tool-surface.json` and `operations/catalog.ts` (`legacy` fields) the remaining hits are:
  - the word `delegate` as an ordinary word: `execution.delegate` (a capability, in `authorization.ts`, `tool-policy.ts`, `handlers.ts`, `research-workflow-tools.ts`), `delegate-tools` import paths (`server.ts`, `gateway/context.ts`, `notice-appender.ts`, `scripts/export-tool-registry.ts`), `delegate.start`/`delegate.wait`/`delegate.cancel` (workflow ids), and the notice prefix `delegat`;
  - resource names that equal a legacy tool name (`access_request`, `execution_report`, `initiative_update`, `issue_comment`, `issue_development_link`, `project_update`, `review_quality`, `review_unreviewed`, `time_summary`) in `gateway/summaries.ts`, `gateway/read.ts`, `gateway/write.ts`, `gateway/messages.ts`, prose in `tool-authorization.ts` and test titles;
  - hook event names `session_start`/`session_end` in `capture/hook-normalizers.ts` (Claude hook events, not tools);
  - text the sdk, cli and API produce, kept as the test expectation: `fetchWith: 'guidance_get'` (`guidance-tools.test.ts`), `brief_context` in the worker preamble (`delegate-tools.test.ts`, cli text), `execution_report_submit(execution=session id` and `record_attachment_get` (`handlers.test.ts`), and `guidance_get`/`docs_check`/`docs_write`/`execution_report_submit` in the seeded workflow guide (`vocabulary-instructions.test.ts`). Phase 4 changes those sources and these expectations together.
- Residual hits are all counted above; the strict step 6 check ("clean or fully explained") is explained, not clean.

## TODO(guidance) list

- None written. Rewritten descriptions use the §7 phrases verbatim where the table covers the name and the general rule (`projects_read`/`projects_write` with `resource` and `action`) otherwise. Phrases such as "Read one with projects_read resource plan_document action get" and "Continue:\nprojects_read resource record_attachment action get {" are mechanical and should be read once by the orchestrator.

## Contradictions found

- The brief says to change one line in `registrar.ts`; the tee deletion from 3a is also in that file's diff, and the catalog lookup line is the 3b change.
- The brief says the catalog is `{ [id]: { route, effect, cli?, legacy } }`; `refParam` stays as well, because the registry reads it.
- The brief's codemod positions do not cover tool names inside template literals, names after `\n` in strings, `startsWith`/regex prefix logic, or `handlers.session_end`-style property access. Those were found by scans and fixed by hand (listed under What changed).
- Inventory ids shared between context tools (3a report).
- `server.test.ts` called for `outputSchema` on every tool; the operations no longer expose it, so that assertion was dropped.

## What is left

- The orchestrator reviews the diff and commits 3a and 3b together.
- Phase 4: guidance seeds, cards, the `projects-core` charter, the sdk/cli/API texts named in the 3a report, and `docs/**`.
- `mcp/dist` is not rebuilt, so the live MCP still serves the old surface until the orchestrator builds it.
