---
brief: 08a-decisions-cite-plan-documents
status: complete
result: Decisions can support tenant-scoped Plan documents and list access-checked metadata without bodies.
worker:
  harness: Codex
  account: unknown
  model: GPT-6
  effort: high
started: 2026-11-14T01:07:00Z
ended: 2026-11-14T01:17:22Z
attempt: 1
---

# Phase 8a report: Decisions cite Plan documents

## Outcome

Complete. Plan documents are accepted reference targets only with `supports`.
Document existence checks are scoped to the tenant. Listings return a title/path label and Plan id only when Plan reading is available; otherwise the label is redacted and the Plan id is absent.
Document bodies are never selected or serialized. Existing consistency checks detect references to deleted documents.

## Changes

| Path | Change |
| ---- | ------ |
| sdk/src/types.ts | Add target type and optional reference metadata. |
| apps/api/src/modules/delivery/delivery.decision-references.ts | Validate relation and resolve access-checked document labels. |
| apps/api/src/modules/delivery/delivery.repository.ts | Read tenant-scoped document metadata for target existence. |
| apps/api/src/modules/delivery/index.ts | Export existing reference reads for the Docs module. |
| apps/api/src/modules/delivery/delivery.decision-references.test.ts | Cover support creation, reverse lookup, invalid relations, tenant rejection, redaction and body omission. |
| apps/api/src/modules/delivery/delivery.decision-targets.test.ts | Verify tenant predicate, metadata-only selection and deleted targets. |
| apps/api/src/modules/delivery/delivery.decision-insights.test.ts | Cover dangling document references after deletion. |
| mcp/src/schemas.ts, mcp/src/decisions-tools.test.ts | Keep target enumeration and description assertion in step. |
| src/features/decisions/decision-record-view.tsx | Recognize document references and show resolved labels. |

## How it works now

Start at `delivery.decision-references.ts#updateDecisionReferences`.
It rejects any Plan document relation other than `supports` using the existing invalid-reference error.
`delivery.repository.ts#targetExists` resolves documents through `findPlanDocumentReference`, with tenant and id predicates.
That query selects only id, Plan id, title and path.
`delivery.decision-references.ts#listForDecision` checks Plan access before exposing its label and id.
Callers composing another module pass `canReadPlans` based on their authorized module access; existing Delivery callers have already passed Delivery authorization.
`listForTarget`, exported as `listDecisionsForTarget`, uses the existing reverse reference query.
`delivery.decision-insights.ts#decisionChecks` already calls the same existence check, so deleted documents become dangling targets.

## Contracts added or changed

`decisionTargetTypeSchema`: `plan-document` immediately after `plan`.
`decisionReferenceSchema`: optional `label` and `planId`.
`listForDecision`: optional server access argument `{ canReadPlans: boolean }`.
Delivery module exports: `listDecisionsForTarget`, `listDecisionReferences`.
No database schema or migration changes; `DecisionReference.targetType` is plain text with no CHECK in the migrations.
`sdk/src/decision-mentions.ts` contains mention parsing only and has no target enumeration to update.

## Decisions taken and deviations

Existing references did not carry target labels, so optional metadata fields were added to the SDK contract.
Plan metadata is checked through the existing Plan read and redacted when that read fails.
The deletion test models the missing target after cascade deletion; a live cascade test could not run here.
Worker model labels in the brief were not used to delegate: the shared rules explicitly prohibit delegation.

## Verification

| Command | Result | Observed / not run / could not run here |
| ------- | ------ | --------------------------------------- |
| `pnpm --filter @876/projects exec vitest run src/types src/decision-mentions.test.ts` | 8 files, 95 tests passed. | observed |
| `pnpm --filter @876/projects-api exec vitest run src/modules/delivery/delivery.decision-references.test.ts src/modules/delivery/delivery.decision-insights.test.ts` | 2 files, 36 tests passed. | observed |
| `pnpm --filter @876/projects-api exec vitest run src/modules/delivery/delivery.decision-targets.test.ts` | 1 test passed. | observed |
| `pnpm --filter @876/projects-mcp exec vitest run src/decisions-tools.test.ts` | 21 tests passed. | observed |
| `cd mcp && NODE_OPTIONS=--max-old-space-size=2400 node ../node_modules/typescript/bin/tsc --noEmit` | Exit 0. | observed |
| `pnpm exec prettier --write sdk/src/types.ts apps/api/src/modules/delivery/delivery.repository.ts apps/api/src/modules/delivery/delivery.decision-references.ts apps/api/src/modules/delivery/delivery.decision-references.test.ts apps/api/src/modules/delivery/delivery.decision-insights.test.ts mcp/src/schemas.ts mcp/src/decisions-tools.test.ts src/features/decisions/decision-record-view.tsx` | Passed. | observed |
| `pnpm exec prettier --write apps/api/src/modules/delivery/delivery.decision-targets.test.ts` | Passed. | observed |
| `pnpm exec eslint sdk/src/types.ts apps/api/src/modules/delivery/delivery.repository.ts apps/api/src/modules/delivery/delivery.decision-references.ts apps/api/src/modules/delivery/delivery.decision-references.test.ts apps/api/src/modules/delivery/delivery.decision-insights.test.ts mcp/src/schemas.ts mcp/src/decisions-tools.test.ts src/features/decisions/decision-record-view.tsx` | No errors; 7 existing unused-variable warnings in delivery.repository.ts. | observed |
| `docker ps --filter name=876-projects-issues-test-postgres --format '{{.Names}} {{.Ports}}'` | Docker socket permission denied. | could not run here |
| `pnpm test:api:delivery-db` | Could not confirm designated container; did not start or modify Docker. | not run |
| Root, SDK, API type checks | types not checked on this host. Manually checked null/undefined, BigInt conversion and awaits. | not run (shared host rules) |

## Out-of-scope edits

`delivery.repository.ts`: existing target existence owner must recognize the added type.
`delivery.decision-insights.test.ts`: verify the existing consistency owner handles deletion.
`delivery/index.ts`: expose the reads for 08c without importing another module's internals.
`src/features/decisions/decision-record-view.tsx`: brief explicitly requires updating the web target enumeration.

## Not done

Live database cascade verification could not run here.

## Notes for the orchestrator

No commits. Concurrent Docs collector/statistics edits were preserved.
The Docs controller in 08c must pass its actual Delivery/Plan module access into `listDecisionReferences`.

## Orchestrator review (attempt 1)

Diff read; scoped tests pass (observed). Not run: DB integration, SDK/API type checks (host limit).
