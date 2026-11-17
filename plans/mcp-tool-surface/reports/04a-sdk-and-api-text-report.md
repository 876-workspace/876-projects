# Phase 4a report: SDK text and API notices

Status: partial (typecheck could not run here; one item for mcp/src, see below).

## What changed
- 22 files under `sdk/src` and 47 under `apps/api/src` (text and test expectations only). Heaviest: `sdk/src/guidance/seed.ts`, `cards.ts`, `contracts.ts`, `docs-rules.ts`, `work-lints.ts`, `notices.ts`, `product/editions.ts`, `agent-brief.ts`, `apps/api/src/modules/delivery/{delivery.notice-service,delivery.context-service,delivery.completion,delivery.service,...}.ts`, `modules/guidance/guidance.service.ts`, `modules/agent-sessions/agent-session.service.ts`, `http/{errors,result,internal-auth}.ts`, `modules/plans/plans.service.ts`, `modules/releases/release-notices.ts`, and their tests.
- Method: one substitution table built from `inventory.csv` (agent-text section 7 rule): workflows -> "the `x.y` workflow", session tools -> `projects_session <action>`, context tools -> `projects_context`, reads -> `projects_read resource R`, writes -> `projects_write resource R action A`, `guidance_get("x")` -> "the guidance x (projects_read resource guidance)". Grammar fixed by hand where the output read wrong.
- `docs/architecture/editions-feature-map.md` rows 37 and 43 changed to match `sdk/src/product/editions.ts` (a test mirrors them row for row).
- Not touched (verify only): `sdk/src/guidance/agent-instructions.ts`, `agent-instructions.test.ts`.

## Decisions made
- `execution_report_submit(...)` call syntax became "the execution.report workflow (execution=..., ...)"; `docs_check` etc. read "the docs.check workflow".
- Guidance card trigger `tools:` in `seed.ts` are matched against `toolName` (behaviour). They now hold operation ids: `delegate.start`, `delegate.cancel`, `context.assignment`. Resolver tests use operation ids too.
- Delegation card, `agent-session.service.ts` worker prompt: shortened wording to stay inside the existing 600-character test budgets.
- Fixture names in `doc-generators.test.ts`, `docs.catalog.test.ts`, `docs.collectors.test.ts` are arbitrary registry inputs, left as written (reverted my substitution there).
- `sdk/src/runtime/__fixtures__/**` are recorded native stores; left unchanged (4c owns them; they contain no tool-call shape that tests use).

## Behaviour changes (file:line, all by operation id; none touch authorization)
- `sdk/src/guidance/seed.ts` (`tools:` arrays, ~lines 632, 649, 667, 680, 697): tool names -> operation ids. Needs the MCP to send the operation id as `toolName` to `guidance.resolve` (see mcp/src list).
- No notice appender change was needed in the API: no API code compares a tool name.

## Left as-is on purpose (explained)
- `sdk/src/guidance/resolver.ts:299`, `sdk/src/types/guidance.ts:419`, `types/guidance.test.ts:318`: `fetchWith: 'guidance_get'` is a literal in the guidance resolve response contract. Changing it is a contract change (forbidden). Needs a decision.
- `apps/api/src/modules/delivery/delivery.context-service.ts:1277`, tests `delivery.brief-context.test.ts:363,400`: `'brief_context'` is a stored exposure surface value, not agent text.
- `sdk/src/guidance/delivery.ts:52`: keyword regex over guidance text for the liveSessions feature; the old names only widen matching. Left.
- `sdk/src/guidance/agent-instructions.ts` lines 7-8, 45: the legacy `MCP_CHARTER` constant still exists and names `guidance_resolve`, `guidance_get`, `brief_context`. Brief says verify only; it should be deleted by whoever owns 3a/6 (is it still imported?). Contradiction found.
- Ordinary words and ids: `delegate` verb, `issue_comment` (reaction/comment subject type, GitHub event), `execution.delegate` (capability id), `access_request` (entity name).
- `docs.catalog.test.ts`, `docs.collectors.test.ts`, `doc-generators.test.ts`: fixture tool names.
- `agent-instructions.test.ts`: the deliberate list of forbidden legacy names.

## Checks
- `pnpm --dir sdk exec vitest run src` -> 219 files, 2179 tests passed -> observed
- `pnpm --dir apps/api exec vitest run <15 changed non-integration test files>` -> 269 passed -> observed
- `pnpm --dir apps/api exec vitest run src/modules/agent-sessions src/modules/docs/__tests__/docs.catalog.test.ts` -> passed -> observed
- Integration tests needing a database (`*.integration.test.ts`, text expectations edited) -> not-run
- `pnpm --dir sdk typecheck` -> V8 out of memory, exit 134 -> could-not-run-here
- `pnpm --dir apps/api typecheck` -> V8 out of memory, exit 134 -> could-not-run-here
- legacy-name `rg` over `sdk/src apps/api/src` -> only the items listed above remain -> observed
- Seed digest/version: `sdk/src/guidance/digest.ts` is computed from content; no manual bump needed -> observed (seed tests pass)

## TODO(guidance)
- None added. Existing `TODO(guidance)` in `sdk/src/types/guidance.ts:389` kept.

## For mcp/src (not edited)
- When resolving guidance for a failed call, pass the operation id (e.g. `delegate.start`), not `projects_workflow`, as `toolName` to `client.guidance.resolve` (`mcp/src/live-guidance.ts` `failureCard`), or the troubleshooting cards never match.
- Remove `MCP_CHARTER` and its users if unused.

## What is left
- Decide `fetchWith: 'guidance_get'` contract value.
- Run typecheck on a larger host.
