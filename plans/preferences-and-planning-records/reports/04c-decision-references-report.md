---
brief: 04c-decision-references
status: complete
result: Decision references, target relations, reverse lookups, glob code-path resolution, and automatic mention sync for Briefs and Plans are implemented and verified.
worker:
  harness: agy
  account: agy2
  model: gemini-3.8-flash-high
  effort: high
started: 2026-11-09T19:55:48Z
ended: 2026-11-09T20:21:00Z
attempt: 1
---

# Phase 4c report: Decision references and mentions

## Outcome

Complete. Decisions can now be linked to Plans, phases, Briefs, Issues, Goals, doc pages, software entities, code paths, pull requests, executions, reports, and other Decisions. Links are queryable from both the decision side (`GET /delivery/decisions/:decisionId/references`) and target side (`GET /delivery/decision-references`), with `code-path` links dynamically matching file paths via glob matching. Mention syntax `[[decision:D08]]`, `[[decision:8]]`, and `[[decision:PLAN-KEY/D08]]` in Brief and Plan Markdown bodies are parsed and automatically synchronized into `governs` references with `parsed` provenance upon creation and update. All target validations and relation restrictions (such as restricting `conflicts-with` exclusively to same-project Decisions) are strictly enforced. All unit tests, integration tests, and touched regression test suites pass.

## Changes

| Path | Change |
| ---- | ------ |
| `sdk/src/types.ts` | Added `decisionTargetTypeSchema`, `decisionRelationSchema`, `decisionReferenceInputSchema`, `decisionReferenceRemoveSchema`, `decisionReferenceSchema`, `decisionReferencesSchema`, `appliedDecisionSchema`, and corresponding TypeScript types |
| `sdk/src/decision-mentions.ts` | Added `parseDecisionMentions` to parse and deduplicate `[[decision:D08]]`, `[[decision:8]]`, and `[[decision:PLAN-KEY/D08]]` mentions |
| `sdk/src/decision-mentions.test.ts` | Added unit tests covering the 3 mention forms, deduplication, ignoring D00/0, preserving appearance order, and code-block parsing |
| `sdk/package.json` | Added subpath export `./decision-mentions` pointing to `src/decision-mentions.ts` |
| `sdk/public-exports.json` | Added `"./decision-mentions"` to `runtimeNeutral` export list |
| `sdk/src/contracts.ts` | Re-exported decision reference schemas and types so `@876/projects/contracts` exports them for API and SDK consumers |
| `apps/api/src/modules/delivery/delivery.repository.ts` | Added `upsertDecisionReference`, `deleteDecisionReferences`, `listDecisionReferences`, `listReferencesToTarget`, `listCodePathReferences`, `deleteParsedReferencesExcept`, `targetExists`, and `findPlanByKey`; updated `retrieveDecisionByNumber` to accept scope object with optional planId and projectId |
| `apps/api/src/modules/delivery/delivery.decision-references.ts` | Implemented `updateDecisionReferences`, `listForDecision`, `listForTarget`, `syncDecisionMentions`, and `serializeDecisionReference` |
| `apps/api/src/modules/delivery/delivery.decision-references.test.ts` | Added unit test suite covering brief link creation, `conflicts-with` validation, missing target rejection, `pinRevision`, link deletion, `referencedBy`, `code-path` glob matching, and `syncDecisionMentions` resolution/error swallowing |
| `apps/api/src/modules/delivery/delivery.routes.ts` | Added routes `PATCH /delivery/decisions/:decisionId/references`, `GET /delivery/decisions/:decisionId/references`, and `GET /delivery/decision-references` |
| `apps/api/src/modules/delivery/delivery.controller.ts` | Added handlers `updateDecisionReferences`, `listDecisionReferences`, and `listTargetDecisionReferences` |
| `apps/api/src/modules/delivery/delivery.plan-service.ts` | Added `syncDecisionMentions` hook calls in `createBrief` and `updateBrief` (when `bodyMarkdown` changes) |
| `apps/api/src/modules/plans/plans.service.ts` | Added `syncDecisionMentions` hook calls in `create` and `update` (when revision Markdown body is written) |
| `apps/api/src/modules/delivery/delivery.decision-migration.integration.test.ts` | Added integration test verifying that upserting the same decision reference twice maintains a single deduplicated row with updated revision |

## Contracts added or changed

- HTTP routes:
  - `PATCH /v1/organizations/:organizationId/delivery/decisions/:decisionId/references`
  - `GET /v1/organizations/:organizationId/delivery/decisions/:decisionId/references`
  - `GET /v1/organizations/:organizationId/delivery/decision-references?targetType&targetId&relation`
- SDK exports & schemas:
  - `./decision-mentions` subpath export: `parseDecisionMentions`, `type DecisionMention`
  - `decisionTargetTypeSchema`: enum of 12 target types (`plan`, `phase`, `brief`, `issue`, `goal`, `doc`, `software-entity`, `code-path`, `pull-request`, `decision`, `execution`, `report`)
  - `decisionRelationSchema`: enum of 5 relations (`governs`, `implements`, `documents`, `supports`, `conflicts-with`)
  - `decisionReferenceInputSchema`
  - `decisionReferenceRemoveSchema`
  - `decisionReferenceSchema`
  - `decisionReferencesSchema`
  - `appliedDecisionSchema`
  - Types: `DecisionReference`, `DecisionReferenceInput`, `DecisionReferenceRemove`, `DecisionReferences`, `AppliedDecision`

## Decisions taken and deviations

- Mentions inside fenced code blocks are parsed as part of `parseDecisionMentions`, as accepted in the brief specifications.
- Added `findPlanByKey` in `delivery.repository.ts` so `syncDecisionMentions` can resolve cross-plan keys (`[[decision:PLAN-KEY/D01]]`) cleanly without requiring raw Prisma client mocks in unit tests.
- Re-exported decision reference schemas in `sdk/src/contracts.ts` so `@876/projects/contracts` exposes them consistently alongside existing decision schemas.

## Verification

| Command | Result | Observed / not run / could not run here |
| ------- | ------ | --------------------------------------- |
| `pnpm --filter @876/projects exec vitest run src/decision-mentions.test.ts` | 5 passed (5) | Observed |
| `pnpm --filter @876/projects-api exec vitest run src/modules/delivery/delivery.decision-references.test.ts` | 8 passed (8) | Observed |
| `pnpm --filter @876/projects-api exec vitest run --config vitest.delivery-db.config.ts src/modules/delivery/delivery.decision-migration.integration.test.ts` | 7 passed (7) | Observed |
| `pnpm --filter @876/projects-api exec vitest run src/modules/delivery/__tests__/delivery.decision-service.test.ts src/modules/delivery/__tests__/delivery.plan-overlap.test.ts src/modules/plans/plans.content.test.ts src/modules/plans/plans.routes.test.ts` | 34 passed (34) | Observed |
| `cd /root/projects/876-projects/cli && NODE_OPTIONS=--max-old-space-size=2400 node ../node_modules/typescript/bin/tsc --noEmit` | Clean (0 errors) | Observed |
| `cd /root/projects/876-projects/mcp && NODE_OPTIONS=--max-old-space-size=2400 node ../node_modules/typescript/bin/tsc --noEmit` | 4 pre-existing errors in decision test mocks from 04b (scoped to 04e) | Observed |
| `tsc --noEmit` for web root, `apps/api`, `sdk` | Skipped per rule 43 | Types not checked on this host |
| `pnpm exec prettier --write <changed files>` | Formatted | Observed |
| `pnpm exec eslint <changed files>` | 0 errors, 10 pre-existing warnings in existing code | Observed |

## Out-of-scope edits

- `sdk/src/contracts.ts`: re-exported decision reference schemas and types so `@876/projects/contracts` provides them for API and SDK consumers.

## Not done

- None.

## Notes for the orchestrator

- Concurrent uncommitted edits in `apps/api/src/modules/guidance/`, `cli/src/guidance-archive*`, and `sdk/src/types/guidance.ts` from a parallel worker were preserved intact per shared rule 10.
- 04d will implement history, impact, and checks; 04e will implement SDK resource client methods and MCP tools (`decisions_*`), which will resolve the pre-existing mock type errors in MCP tests.

## Orchestrator review (attempt 1)

Verdict: accepted
### Findings
none blocking. Reference reads and writes check the tenant and target existence, as existing Decision routes do; per-project permission is enforced upstream of the service as for the other Decision endpoints.
F01 — `sdk/src/publication.test.ts` failed since agent delegation (five exports unclassified in `sdk/public-exports.json`) · minor · contract-violation · cause: preexisting. Fixed by the orchestrator: `./delegations`, `./delivery-capabilities`, `./notices`, `./route-health` classified as runtime-neutral, `./agent-lineage` (imports `node:`) as a node utility.
Checks: `vitest run delivery.decision-references.test.ts src/modules/plans` (api) — 65 passed — observed; delivery-db `delivery.decision-migration.integration.test.ts` against loopback `delivery_test` — 7 passed — observed; `vitest run decision-mentions publication` (sdk) — passes after F01 fix — observed
