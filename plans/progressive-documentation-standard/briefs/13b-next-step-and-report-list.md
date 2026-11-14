---
size: medium
parent: 13-known-and-next
dependsOn:
  - 13a-what-is-known
scopePaths:
  - apps/api/src/modules/delivery/delivery.completion.ts
  - apps/api/src/modules/delivery/delivery.context-service.ts
  - apps/api/src/modules/delivery/delivery.report-service.ts
  - apps/api/src/modules/guidance/guidance.service.ts
  - apps/api/src/modules/docs/docs.units.ts
  - apps/api/src/modules/docs/docs.reconcile.ts
  - sdk/src/types/guidance.ts
  - sdk/src/types.ts
  - mcp/src/docs-unit-tools.ts
  - mcp/src/agent-session-tools.ts
  - mcp/src/guidance-tools.ts
forbiddenPaths:
  - apps/api/prisma
---

# Phase 13b: Next step and report list

Size: M. Worker: **Sonnet, effort medium**. Parent: `13-known-and-next.md`. Depends on: 13a accepted.

## Goal

Documentation is one requirement in the tracking health checklist; results that end a step carry a line that names the next call; and a submitted implementation report lists the pages its Execution published without the worker typing them. Proven by the API and MCP tests below.

## Confirm first (orchestrator, before launch)

- `resolveTrackingRequirements(state)` in `apps/api/src/modules/delivery/delivery.completion.ts` (called by `resolveTrackingHealth`, line 663): the shape of one requirement (its key, label, state and any message field) and the fields of `RunCompletionState` that carry docs debt. Record them here.
- Which MCP tools return session results: `session_end`, `execution_report_submit` (in `mcp/src/agent-session-tools.ts` or `mcp/src/work-session.ts`). Name the functions that build their text.
- How a published page and a no-impact record are tied to an Execution: `DocsRequirementResolution.executionId` exists; name the column or revision field that records which Execution published a page with `docs_write`.
- The function in `apps/api/src/modules/delivery/delivery.report-service.ts` that stores a submitted report body.

## Context

- Requirement states that exist: `satisfied`, `not-required`, `pending`, `missing`, `failed`, `unavailable`. `guidance.service.ts` (lines 347–356) sets `compliance.tasks` and `compliance.evidence` from the Run context.
- `docsDebtForRun` in `apps/api/src/modules/docs/docs.reconcile.ts` (line 199) gives a Run's open requirements; since Phase 4 each open requirement may be `incomplete`.
- `plans/progressive-documentation-standard/guidance/agent-text.md` §11 (the line the server writes under the report's "Documentation" heading) and §13 (the four requirement lines and the `DOCS_OPEN` warning).

## Contracts

- Tracking requirement with key `docs`:
  - `not-required`: the Documentation module is off, or the Run has no docs requirement;
  - `missing`: at least one required page does not exist, or is a stub or stale;
  - `pending`: every required page exists and at least one lacks required fields;
  - `satisfied`: nothing open.
  Its message is the matching line of §13.
- `guidance_resolve`: `compliance.docs` is `'not-required' | 'open' | 'ready'` (`open` for `missing` and `pending`). At the boundary `completion`, when it is `open`, the warning `DOCS_OPEN` of §13 is added.
- The text results of `docs_check`, `docs_write`, `execution_report_submit` and `session_end` end with the requirement's message on its own line. With the module off, no line is added.
- Report append: when an implementation report is submitted and its body has no section whose heading is "Documentation" or one of that section's synonyms, the server appends:

```markdown
## Documentation

Added by 876 from what this session published.

| Page | Kind | State |
| ---- | ---- | ----- |
| <unitKey> | <kind> | <complete | missing fields: a, b> |

No-impact reasons:
- <path>: <reason>
```

  The table is omitted when no page was published and the list when no reason was recorded; when both are empty the section's body is `Nothing was published and no no-impact reason was recorded.` When the body already has the section, it is left as the worker wrote it.

## Steps

1. Add the `docs` requirement to `resolveTrackingRequirements`, computed from the Run's docs debt. It never contributes a completion blocker; blocking is the gate's job (Phase 5).
2. Set `compliance.docs` and the `DOCS_OPEN` warning in `guidance.service.ts`; add the field to the schema in `sdk/src/types/guidance.ts`.
3. Return the requirement's message from the API for the four operations, and append it in the four MCP text results.
4. Append the report section on submit, for the report kind `implementation` only, in the function named under "Confirm first". The stored body is the appended body, so a reader and an import both see it.
5. Nothing in this brief changes what completes or what is blocked.

## Tests

- A Run with one open contract requirement: the `docs` requirement is `missing` and its message ends "Next: docs_check with your changed paths."
- The same after a page without required fields is published: `pending`, message naming the unit key.
- After the fields are filled: `satisfied`, and `compliance.docs` is `ready`.
- Module off: `not-required`, no line on any result, no `DOCS_OPEN`.
- `guidance_resolve` at the boundary `completion` with an open requirement includes `DOCS_OPEN`; at the boundary `startup` it does not.
- Submitting an implementation report with no Documentation section, from an Execution that published two pages and recorded one no-impact reason, stores a body with the table of two rows and the reason. Submitting one that already has "## Documentation" stores it unchanged. A research report is never appended to.
- A Run with an open requirement and `docs.gate` unset still completes.

## Verification

```bash
pnpm --filter @876/projects-api exec vitest run src/modules/delivery/delivery.completion.test.ts src/modules/guidance src/modules/docs
pnpm --filter @876/projects-mcp exec vitest run src/docs-unit-tools.test.ts src/agent-session-tools.test.ts src/guidance-tools.test.ts
pnpm test:api:delivery-db
cd /root/projects/876-projects/mcp && NODE_OPTIONS=--max-old-space-size=2400 node ../node_modules/typescript/bin/tsc --noEmit
```

## Report

`plans/progressive-documentation-standard/reports/13b-next-step-and-report-list-report.md`.
