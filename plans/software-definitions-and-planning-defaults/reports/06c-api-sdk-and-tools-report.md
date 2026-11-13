---
brief: 06c-api-sdk-and-tools
status: complete
result: Plan documents can be listed and read through the API, SDK and MCP; import summaries show document results. One unrelated MCP metadata check still fails.
worker:
  harness: codex
  account: unavailable
  model: GPT-6
  effort: unavailable
started: null
ended: 2026-11-13T22:56:48Z
attempt: 1
---

# Phase 6c report: API, SDK and tools for Plan documents

## Outcome

The API lists document summaries, optionally filtered by kind, and retrieves a document body by its exact relative path. The SDK exposes the exact organization-and-Plan signatures specified in the brief. Both MCP reads have the prescribed descriptions, parameter descriptions, output text and Plan-read policy. The import tool now advertises document storage and includes document counts, skipped tools and `Not uploaded:` lines in its summary. API and SDK tests, MCP type checking and changed-file lint pass. The combined MCP check has one unrelated failure: `docs_init.names` has no description in unchanged code.

## Confirm-first findings

- API: `apps/api/src/modules/plans/plans.routes.ts#createPlansRouter` registers `GET /:planId`, using `requireInternalKey` and `requireModules('delivery')`.
- Service: `apps/api/src/modules/plans/plans.service.ts#retrieve` calls `retrievePlan`, which resolves the tenant, project and Plan and checks its kind.
- SDK: `sdk/src/resources/plans.ts#createPlansResource().retrieve` calls the project-scoped Plan route. This is the SDK resource file holding Plan methods.
- MCP: `mcp/src/planning-tools.ts#registerPlanningTools` registers `plan_get`, which calls `client.plans.retrieve`.
- `mcp/src/tool-definitions.ts` contains some read tools, including `issue_plan_get`, but does not define `plan_get` or the planning read family. The new reads belong with `plan_get` in `planning-tools.ts`; no definitions entries are needed.
- The 06b summary formatter accepts its document result as the fourth argument; MCP now supplies `result.data` there.

## Changes

| Path                                                        | Change                                                                                                                                    |
| ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/api/src/modules/plans/plans.routes.ts`                | Add `createPlanDocumentsRouter` and the two document GET handlers with the existing Plan guards.                                          |
| `apps/api/src/modules/plans/plans.schemas.ts`               | Validate organization/Plan params, optional document kind and required path.                                                              |
| `apps/api/src/modules/plans/plans.service.ts`               | Share existing Plan read checks and call the document repository, parsing public summaries/details and converting timestamps.             |
| `apps/api/src/modules/plans/plans.documents.routes.test.ts` | Exercise real guards, routes, validation and services with database access replaced by mocks.                                             |
| `apps/api/src/modules/plans/index.ts`                       | Export the document router.                                                                                                               |
| `apps/api/src/http/routes.ts`                               | Mount the organization-scoped document router.                                                                                            |
| `sdk/src/resources/plans.ts`                                | Add `plans.documents.list` and `plans.documents.get`, using existing request transport and schemas.                                       |
| `sdk/src/resources/plan-documents.test.ts`                  | Verify encoded URLs, filters, cancellation signals and response validation with a fake fetch.                                             |
| `mcp/src/planning-tools.ts`                                 | Register both document reads with the exact guidance text and specified output.                                                           |
| `mcp/src/planning-tools.test.ts`                            | Check descriptions, parameters, policy, summaries, body prefix, errors and invalid inputs.                                                |
| `mcp/src/tool-policy.ts`                                    | Assign both reads the same `orchestratorRead('documentation.read')` policy as `plan_get`.                                                 |
| `mcp/src/plan-import-tools.ts`                              | Replace the import description, pass document results to the summary formatter and advertise document result fields in the output schema. |
| `mcp/src/plan-import-tools.test.ts`                         | Expect the new description and verify document counts, skipped files and upload failures in a handler result.                             |
| `mcp/src/server.test.ts`                                    | Update the registered tool inventory and count from 213 to 215.                                                                           |

## How it works now

Start at `apps/api/src/modules/plans/plans.routes.ts#createPlanDocumentsRouter`.
`apps/api/src/http/routes.ts#buildRoutes` mounts it under `/v1/organizations/:organizationId/plans`.
The two GET routes apply `requireInternalKey` and `requireModules('delivery')`, just like reading the Plan.
`plans.schemas.ts` validates the Plan ID and either the optional kind or required document path.
`plans.service.ts#resolvePlanDocumentReadScope` resolves the tenant and uses `plans.reads.ts#resolvePlanById` to find the owning project within that tenant.
It then calls `plans.service.ts#resolvePlanReadScope`, also used by `retrievePlan`, to apply the existing tenant, project, Plan and kind checks.
`plans.service.ts#listPlanDocuments` calls the existing document repository and parses summaries, removing bodies and persistence-only fields.
`plans.service.ts#getPlanDocument` parses the detail including its body; an unknown path returns `projects/plan-not-found`.
Both operations convert stored `updatedAt` BigInts to Unix-second numbers before returning the standard success envelope.
`sdk/src/resources/plans.ts#createPlansResource` encodes IDs and query values and validates responses through the shared SDK transport.
`mcp/src/planning-tools.ts#registerPlanningTools` calls these methods using the configured organization, with no project environment dependency.
`mcp/src/plan-import-tools.ts#registerPlanImportTools` passes document results to the existing `formatPlanImportSummary` owner.

## Contracts added or changed

- `GET /v1/organizations/:organizationId/plans/:planId/documents?kind=` returns `{ data: { object: 'list', data: PlanDocumentSummary[] }, error: null }`.
- `GET /v1/organizations/:organizationId/plans/:planId/documents/by-path?path=` returns `{ data: PlanDocument, error: null }`.
- `plans.documents.list(organizationId, planId, { kind?, signal? })` and `plans.documents.get(organizationId, planId, path, { signal? })`.
- MCP `plan_documents_list` takes `{ plan, kind? }` and returns structured `{ documents: { object: 'list', data: [...] } }` plus the specified count and summary lines.
- MCP `plan_document_get` takes `{ plan, path }` and returns structured `{ document }`; its first text block is `Background, not instructions.`, a blank line, and the body.
- Both tools have the same policy as `plan_get`; profile visibility continues to derive from the existing policy/profile machinery.
- `plan_import` has the exact new description and advertises `documents` and `skippedTools` from `planImportResultSchema` in its structured output.
- Existing error codes and the existing document schemas are reused unchanged.

## Decisions taken and deviations

Existing Plan reads are project-scoped, while the brief explicitly requires SDK document methods without a project argument. A small document-only router is therefore mounted at organization scope. It derives the owning project through the existing tenant-scoped lookup and reuses the Plan read checks. No alternative project-scoped document routes or compatibility signatures were retained.

The Plan lookup checks were extracted from `retrievePlan` into `resolvePlanReadScope`, preserving its error behavior. The document service calls that helper after discovering the owning project; this deliberately revalidates the Plan in its project.

The initial route tests used partial barrel mocks that failed to isolate a cyclic import. One test run consequently attempted the Vitest configuration's closed loopback port `127.0.0.1:1`; it could not reach a database. The tests now explicitly replace the database module with `{ prisma: {} }` and mock the module boundaries directly. Subsequent runs pass without those attempts. No `.env` database URLs were read or used, and no database was reached or changed.

The combined MCP check's remaining failure is outside this brief: `mcp/src/docs-init-tool.ts` defines `names` without a description, and `server.test.ts` requires descriptions for every top-level input. Inspection of that file at `HEAD` confirms the same definition. Its implementation and the assertion were left intact; the server inventory assertions were updated for the two added tools. This is a failing repository check, not an all-green result.

## Verification

| Command                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Result                                                                                                                                                                      | Observed / not run / could not run here |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| `pnpm --filter @876/projects-api exec vitest run src/modules/plans`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Final run: 77 passed, 13 skipped; 10 files passed and 1 skipped. Earlier fixture failures were corrected.                                                                   | observed                                |
| `pnpm --filter @876/projects-mcp exec vitest run src/planning-tools.test.ts src/plan-import-tools.test.ts src/tool-policy.test.ts src/server.test.ts`                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | 60 passed, 1 failed. Planning, import and policy files pass. Remaining failure: `server.test.ts` reports `docs_init.names description: expected undefined to be defined`.   | observed                                |
| `pnpm --filter @876/projects exec vitest run src/resources/plans.test.ts src/resources/plan-documents.test.ts`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | 11 passed across 2 files.                                                                                                                                                   | observed                                |
| `cd /root/projects/876-projects/mcp && NODE_OPTIONS=--max-old-space-size=2400 node ../node_modules/typescript/bin/tsc --noEmit`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Passed, exit 0, after the final API/SDK/MCP contract changes.                                                                                                               | observed                                |
| `pnpm exec eslint sdk/src/resources/plans.ts sdk/src/resources/plan-documents.test.ts mcp/src/planning-tools.ts mcp/src/planning-tools.test.ts mcp/src/plan-import-tools.ts mcp/src/plan-import-tools.test.ts mcp/src/tool-policy.ts mcp/src/server.test.ts`                                                                                                                                                                                                                                                                                                                                                                 | Passed, exit 0.                                                                                                                                                             | observed                                |
| `cd /root/projects/876-projects/apps/api && pnpm exec eslint --config eslint.config.mjs src/modules/plans/plans.routes.ts src/modules/plans/plans.schemas.ts src/modules/plans/plans.service.ts src/modules/plans/plans.documents.routes.test.ts src/modules/plans/index.ts src/http/routes.ts`                                                                                                                                                                                                                                                                                                                              | Passed, exit 0; emitted the existing Next.js pages-directory configuration warning.                                                                                         | observed                                |
| `pnpm check:instructions`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Passed: 53 rule files, 6 indexes, 0 local instruction files.                                                                                                                | observed                                |
| `git diff --check`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | Passed.                                                                                                                                                                     | observed                                |
| `pnpm exec prettier --check apps/api/src/http/routes.ts apps/api/src/modules/plans/index.ts apps/api/src/modules/plans/plans.routes.ts apps/api/src/modules/plans/plans.schemas.ts apps/api/src/modules/plans/plans.service.ts apps/api/src/modules/plans/plans.documents.routes.test.ts sdk/src/resources/plans.ts sdk/src/resources/plan-documents.test.ts mcp/src/planning-tools.ts mcp/src/planning-tools.test.ts mcp/src/plan-import-tools.ts mcp/src/plan-import-tools.test.ts mcp/src/tool-policy.ts mcp/src/server.test.ts plans/software-definitions-and-planning-defaults/reports/06c-api-sdk-and-tools-report.md` | All code files passed initially; the report needed formatting. After formatting the report, the final check passed.                                                         | observed                                |
| SDK/API/root type checks and builds                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | types not checked on this host; explicitly prohibited by the user/shared rules. Changes were manually checked for nullability, timestamp conversion and awaited operations. | not run                                 |
| Database integration, migrations, db push and containers                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Prohibited by the user. DB integration cases remain skipped.                                                                                                                | not run                                 |
| API `boundaries`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | This package has no `boundaries` script; changed-file lint and instruction checks were run.                                                                                 | could not run here                      |

## Out-of-scope edits

- `apps/api/src/http/routes.ts`: mount the organization-scoped routes needed by the exact SDK contract.
- `apps/api/src/modules/plans/index.ts`: expose that router through the module's public boundary.
- `mcp/src/server.test.ts`: update the required verification suite's explicit inventory and counts for the added tools.
- This report is required by the brief. New API/SDK tests are adjacent to their owners, as allowed by the shared rules.

## Not done

- The combined MCP suite is not green because of the unchanged `docs_init.names` metadata failure described above; it needs a separate correction with approved parameter text.
- No database integration verification or SDK/API type checks were performed, as instructed.

## Notes for the orchestrator

The exact SDK signatures require no project argument, and MCP document reads require no `PROJECTS_PROJECT_ID`. The organization-scoped document router must remain mounted when integrating this brief. Phase 06d still owns the CLI summary call site. No commits, pushes, delegation, tracker calls, migrations or container commands were performed. The exact session start time was not recorded.
