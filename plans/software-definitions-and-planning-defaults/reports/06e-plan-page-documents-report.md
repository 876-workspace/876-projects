---
brief: 06e-plan-page-documents
status: complete
result: The Plan detail page lists documents by kind and loads each body only when opened.
worker:
  harness: codex
  account: not exposed by the harness
  model: GPT-6 (exact variant not exposed by the harness)
  effort: not exposed by the harness
started: 2026-11-14T00:03:15Z
ended: 2026-11-14T00:08:00Z
attempt: 1
---

# Phase 6e report: Documents on the Plan page

## Outcome

Complete. The Plan detail sidebar now lists document summaries grouped under the six exact kind labels in the required order. Each row shows the title and path and opens inline using a native disclosure. Opening a file loads its body once, renders Markdown through the same component as the Plan body, and renders other extensions as preformatted text. Empty bodies show `This file is empty.`; empty lists render no Documents section. All 31 targeted tests pass, and lint, formatting, instruction hygiene and whitespace checks pass. No commits, delegation, 876 MCP calls, database writes or deployments were performed.

## Changes

| Path                                                                              | Change                                                                                                                                                   |
| --------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/features/collaboration/components/plans-data.tsx`                            | Mount the independently suspended documents section in the existing Plan sidebar.                                                                        |
| `src/features/collaboration/components/plans-data.test.tsx`                       | Verify the Plan reader passes the correct organization, project and Plan to the section.                                                                 |
| `src/features/collaboration/components/plan-documents-data.tsx`                   | Read summaries using the existing server SDK method and show service failures locally.                                                                   |
| `src/features/collaboration/components/plan-documents-data.test.tsx`              | Verify summaries-only loading, empty results and list failures.                                                                                          |
| `src/features/collaboration/components/plan-documents.tsx`                        | Group summaries, open files inline, cache successful reads and render their content.                                                                     |
| `src/features/collaboration/components/plan-documents.test.tsx`                   | Cover grouping, all labels and ordering, empty lists, lazy reads, reopening, concurrent toggles, literal text, empty files and read failures with retry. |
| `src/lib/client/plans.ts`                                                         | Add the typed, same-origin `plansClient.documents.get` browser read.                                                                                     |
| `src/lib/client/plans.test.ts`                                                    | Verify URL encoding for identifiers and document paths.                                                                                                  |
| `src/app/api/projects/[projectId]/plans/[planId]/documents/by-path/route.ts`      | Adapt authenticated browser reads to the existing owning-service SDK operation.                                                                          |
| `src/app/api/projects/[projectId]/plans/[planId]/documents/by-path/route.test.ts` | Verify the permission guard, organization scoping, path forwarding, cancellation, error envelopes and private no-store caching.                          |

## How it works now

1. Start with `src/features/collaboration/components/plans-data.tsx#PlanData`, the existing body and sidebar owner.
2. Its route is `src/app/(app)/projects/[projectId]/plans/[planId]/page.tsx#PlanPage`; that route requires Projects view access before rendering PlanData.
3. PlanData mounts `plan-documents-data.tsx#PlanDocumentsData` inside a separate Suspense boundary, so this read does not hold up the Plan content.
4. PlanDocumentsData calls `projects.plans.documents.list(orgId, planId)` through `src/lib/clients/projects.ts`; the SDK returns summaries without bodies.
5. `plan-documents.tsx#PlanDocuments` omits an empty list and otherwise groups it using the SDK's `PLAN_DOCUMENT_KINDS` order and guidance §7 labels.
6. `plan-documents.tsx#DocumentRow` shows title and path in a keyboard-accessible native disclosure; opening it calls `src/lib/client/plans.ts#plansClient.documents.get`.
7. `documents/by-path/route.ts#GET` checks `projects.view`, takes the organization from the authenticated session, and forwards the path and cancellation signal to `projects.plans.documents.get`.
8. Authorization, document lookup and path validation remain in the owning API; the adapter returns its envelope and mapped status with `Cache-Control: private, no-store`.
9. Successful bodies stay in row state; an in-flight guard prevents duplicate reads. Failed reads show a local notice and can retry by reopening.
10. `.md` files use `src/components/ui/components/markdown.tsx#Markdown` with the Plan body's newline normalization; other extensions use escaped preformatted text, and zero-length bodies use the exact empty-file copy.

## Contracts added or changed

- Browser client: `plansClient.documents.get(projectId: string, planId: string, path: string)` returns the existing client result envelope containing the SDK's inferred `planDocumentSchema` type.
- Browser route: `GET /api/projects/:projectId/plans/:planId/documents/by-path?path=...` forwards to the existing `plans.documents.get(orgId, planId, path, options)` SDK method.
- No SDK, API-service, persistence or error contracts changed. Reused `planDocumentSummarySchema`, `planDocumentSchema`, `PlanDocumentKind` and `PLAN_DOCUMENT_KINDS` from the existing `@876/projects/contracts` export.

## Decisions taken and deviations

- Confirmed the brief's suggested `src/features/plans` directory does not exist. The actual Plan body and sidebar live in `src/features/collaboration/components/plans-data.tsx`. Kept new components beside that owner, with only the necessary mount and test changes to the existing files. No page route changes were needed.
- Used inline native disclosures to open documents without introducing modal controls or additional interface copy. Successful reads are cached for the lifetime of the row.
- Initial summaries use the existing server SDK directly. Added only the browser get method and its adapter, since listing does not require a browser operation.
- The Suspense fallback is null because the section must be absent until a nonempty summary list is known. File bodies have a local skeleton while loading.
- Used the existing ProjectsNotice component with the returned service message for failures; no new error copy was introduced.
- The first test run identified an unexported `@876/projects/plans` import. Corrected imports to the existing `@876/projects/contracts` entry point without editing the SDK.

## Verification

The working tree was clean at entry and the branch was `feature/software-definitions-and-planning-defaults`.

| Command                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Result                                                                                                                                                                 | Observed / not run / could not run here |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| `git status --short && git diff --stat && git branch --show-current`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Clean initial tree; required branch confirmed.                                                                                                                         | observed                                |
| `pnpm exec vitest run src/features/collaboration/components/plan-documents.test.tsx src/features/collaboration/components/plan-documents-data.test.tsx src/features/collaboration/components/plans-data.test.tsx src/lib/client/plans.test.ts 'src/app/api/projects/[projectId]/plans/[planId]/documents/by-path/route.test.ts'`                                                                                                                                                                                                                                                                                        | First run: 2 suites failed to resolve an unexported SDK subpath; 3 suites and 19 tests passed. After correcting imports, final run: 5 suites, 31 tests passed; exit 0. | observed                                |
| `pnpm exec eslint src/lib/client/plans.ts src/lib/client/plans.test.ts src/features/collaboration/components/plan-documents.tsx src/features/collaboration/components/plan-documents.test.tsx src/features/collaboration/components/plan-documents-data.tsx src/features/collaboration/components/plan-documents-data.test.tsx src/features/collaboration/components/plans-data.tsx src/features/collaboration/components/plans-data.test.tsx 'src/app/api/projects/[projectId]/plans/[planId]/documents/by-path/route.ts' 'src/app/api/projects/[projectId]/plans/[planId]/documents/by-path/route.test.ts'`           | Both runs passed; final exit 0, no findings.                                                                                                                           | observed                                |
| `pnpm exec prettier --check src/lib/client/plans.ts src/lib/client/plans.test.ts src/features/collaboration/components/plan-documents.tsx src/features/collaboration/components/plan-documents.test.tsx src/features/collaboration/components/plan-documents-data.tsx src/features/collaboration/components/plan-documents-data.test.tsx src/features/collaboration/components/plans-data.tsx src/features/collaboration/components/plans-data.test.tsx 'src/app/api/projects/[projectId]/plans/[planId]/documents/by-path/route.ts' 'src/app/api/projects/[projectId]/plans/[planId]/documents/by-path/route.test.ts'` | All matched files use Prettier code style; exit 0.                                                                                                                     | observed                                |
| `pnpm check:instructions`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Instruction hygiene passed: 53 rule files, 6 indexes, 0 local instruction files; exit 0.                                                                               | observed                                |
| `git diff --check`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Passed; exit 0.                                                                                                                                                        | observed                                |
| Root, SDK and API type checks/builds                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | types not checked on this host, as required by the shared host limits. Manually reviewed inferred SDK/client result types, null handling and awaits.                   | not run: prohibited by shared rules     |

## Out-of-scope edits

- `src/features/collaboration/components/plans-data.tsx`, its adjacent test, and the new adjacent `plan-documents*` components/tests: these are the actual Plan detail owner discovered during Confirm first; the suggested feature directory does not exist.
- `src/app/api/projects/[projectId]/plans/[planId]/documents/by-path/route.ts` and its adjacent test: the minimum same-origin transport adapter required for browser-initiated body reads; no such adapter existed.
- This report is the explicitly required deliverable outside the source scope.

## Not done

none

## Notes for the orchestrator

The Plan route and Markdown renderer were confirmed before editing; the route itself is unchanged. No files under `apps/api` or `sdk` were edited. Full type checks were intentionally not run under the shared host limits. Harness account, exact model variant and reasoning effort are not exposed to this worker, so the metadata records that limitation instead of inventing values.

## Orchestrator review (attempt 1)

Diff read; route handler checks projects.view, forwards path and signal, no-store. 27 component, route and client tests pass and eslint is clean (observed). Not run: web type check (host limit).
