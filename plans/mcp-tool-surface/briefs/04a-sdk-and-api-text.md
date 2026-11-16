---
size: large
---

# Phase 4a: Guidance seeds, SDK text and API notices

Decisions: D02. Text: `guidance/agent-text.md` §3, §7. Needs Phase 3b committed. Runs in parallel with 4b, 4c and 5.

## Goal

Nothing the SDK or API tells an agent names a legacy tool. Guidance seeds, report contracts, Brief context text, docs rules, work lints, notices and comments service text all use the six tools and the operation and workflow names.

## Owns

`sdk/src/**` and `apps/api/src/**`, limited to files that contain a legacy tool name. Start from:

```
rg -l -w -f <(node -e "console.log(Object.keys(require('./mcp/src/__fixtures__/legacy-operation-map.json')).join('\n'))") sdk/src apps/api/src
```

Known heavy files: `sdk/src/guidance/seed.ts` (85 mentions), `sdk/src/guidance/agent-instructions.ts`, `sdk/src/docs-rules.ts`, `sdk/src/work-lints.ts`, `sdk/src/guidance/{cards,contracts}.ts`, `sdk/src/types/guidance.ts`, `sdk/src/product/editions.ts`, `apps/api/src/modules/delivery/{delivery.notice-service,delivery.context-service,delivery.worker-authorization}.ts`, `apps/api/src/modules/guidance/guidance.service.ts`, `apps/api/src/modules/comments/comments.service.ts`, plus their tests. Also `plans/mcp-tool-surface/reports/04a-sdk-and-api-text-report.md`.

You may use agy `/swarm` workers: split by file, with `seed.ts` on one worker alone.

## Forbidden

`mcp/**`, `cli/**`, `docs/**`, `src/**` (web), and any file without a legacy name. Never change API routes, request or response contracts, or authorization logic. Text only, plus test expectations of that text.

## Confirm first

For each hit, whether it's **text** (a string an agent or person reads) or **behaviour** (code that compares a tool name, e.g. a notice forced after `execution_report_submit`).

- Text: rewrite with §7.
- Behaviour that depends on MCP tool names: the API no longer sees those names. Find what the MCP now sends (an operation id, via the notice appender keyed in 3b). Switch the comparison to the operation id, and list each one in the report under "Behaviour changes" with file:line.
- `delivery.worker-authorization.ts` authorizes by API route, not tool name. If any hit there is behavioural, stop and report it; don't change authorization.

## Steps

1. Apply `agent-text.md` §7 to every text hit. Keep the sentence's meaning, and change only the words needed for grammar. When the result reads wrong or a tool isn't covered by §7 or the inventory, write `TODO(guidance): <purpose>`.
2. `sdk/src/guidance/agent-instructions.ts`: already done in 2b and 3a. Verify only.
3. Seed versions: if seeds carry a version or digest (`sdk/src/guidance/digest.ts`), bump it the way the existing seed tests require. Seeds arrive in the API as drafts on deploy (plan §5 Phase 7); don't publish anything.
4. Update test expectations of the changed text.

## Verification

- `pnpm --dir sdk exec vitest run src/guidance src/docs-rules.test.ts src/work-lints.test.ts` (whatever exists), then `pnpm --dir sdk typecheck`.
- `pnpm --dir apps/api exec vitest run <changed test files>`. Don't run integration tests that need a database unless the package's README says they run against a local fixture.
- The `rg` command above returns only TODO-marked lines, or hits listed as non-tool words (e.g. `delegate` as a verb), each explained in the report.

## Done when

Checks green, and the report lists every behaviour change and every TODO(guidance).
