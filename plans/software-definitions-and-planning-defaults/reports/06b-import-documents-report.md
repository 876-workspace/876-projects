---
brief: 06b-import-documents
status: partial
result: Document parsing and import are implemented and unit-tested; secret scanning, summary caller wiring, and database verification remain outstanding.
worker:
  harness: codex
  account: unavailable
  model: GPT-6
  effort: unavailable
started: null
ended: 2026-11-13T22:19:03Z
attempt: 1
---

# Phase 6b report: Import documents

## Outcome

The parser classifies documents and counts files under tools. The API imports eligible documents, preserves absent ones, and predicts outcomes on dry runs. The targeted SDK and API unit tests pass with a mocked document store. This is partial because the secret scanner cannot be reused across the permitted package boundaries, the summary callers are forbidden paths, and database verification was prohibited. Phase 06a's report also records that its database verification remains outstanding.

## Changes

| Path | Change |
| ---- | ------ |
| sdk/src/planning-folder.ts | Classify and title documents, count skipped tools, and render document summary details when supplied. |
| sdk/src/planning-folder.test.ts | Cover the real planning folder, classifications, skipped tools, and summary. |
| sdk/src/types.ts | Extend the import result schema and allow a 600 KB file through per-file validation. |
| apps/api/src/modules/delivery/delivery.plan-import.ts | Filter and import documents, count outcomes, and simulate dry runs. |
| apps/api/src/modules/delivery/delivery.plan-import.test.ts | Exercise document writes, no-op imports, limits, dry runs, and preservation using an in-memory mocked repository. |
| apps/api/src/modules/plans/index.ts | Export the document repository operations. |

## How it works now

Start at `sdk/src/planning-folder.ts#parsePlanningFolder`: normalized paths become plan records, documents, or skipped tools.
`planDocumentKindForPath` assigns document kinds and parsing takes the first Markdown heading or filename as the title.
`apps/api/src/modules/delivery/delivery.plan-import.ts#importPlanningFolder` resolves the tenant and project, then finds or creates the Plan.
It processes documents in path order, rejecting entries beyond 200, unsupported extensions, and bodies over 512 KiB.
On a write, each eligible document is passed to `plans/plan-documents.repository.ts#upsertPlanDocument` in its own transaction.
The repository hashes the body and compares the hash, kind, and title before creating or updating; unchanged rows are not written.
Dry runs read existing document metadata and calculate the same actions without writing.
No import path deletes documents missing from the folder.
`formatPlanImportSummary` renders document counts and failures if its fourth argument is provided.

## Contracts added or changed

`ParsedDocument`, `ParsedFolder.documents`, `ParsedFolder.skippedTools`, and `planDocumentKindForPath` replace `ParsedFolder.attachments`. `PlanImportResult` includes `documents` counts, `notUploaded`, and `skippedTools`; `planImportInputSchema` accepts up to 1,000,000 characters per file, subject to the route's request limit. `formatPlanImportSummary` accepts an optional fourth argument containing the document result and skipped count.

## Decisions taken and deviations

The Plan is found using `findPlanBySourceRef` or created via `plansService.create`; its update is also handled by that service. There is no transaction around the full import: existing services use their own write paths, and document writes each have a transaction. The result previously contained `planId`, `runId`, `issueId`, `items`, and `problems`; the summary counts item actions and reports conflicts, staged items, and problems. A dry run simulates creation and updates, with existing records read where available.

The repository-instructions importer uses `redactSecrets` in `cli/src/daemon/redact.ts`, called by `cli/src/guidance-archive.ts`. That private CLI helper is not exported for API use. Reusing it properly requires moving or exposing shared behavior and updating the CLI, which this brief forbids; documents therefore have no secret scan. An Issue could not be filed: no 876 Projects MCP tools were available in this session and the user prohibited commands that touch a database. The security gap must be tracked and resolved before relying on document import for sensitive content.

The route receives `files: { path, content }[]`; `apps/api/src/application.ts` applies the default 1 MB JSON limit to plan imports. The prior 500,000-character per-file limit rejected the requested oversized-file test before the importer could report it, so it was raised to 1,000,000 characters. The aggregate request limit still applies.

CLI and MCP currently call the summary formatter with three arguments. Wiring their fourth argument requires editing explicitly forbidden paths, so their displayed summaries do not yet include document results. The API response contains them.

## Verification

| Command | Result | Observed / not run / could not run here |
| ------- | ------ | --------------------------------------- |
| `pnpm --filter @876/projects exec vitest run src/planning-folder.test.ts` | 9 tests passed. | observed |
| `pnpm --filter @876/projects-api exec vitest run src/modules/delivery/delivery.plan-import.test.ts` | 21 tests passed; document storage mocked. | observed |
| `pnpm test:api:delivery-db` | Not run: user prohibited commands that touch a database. | not run |
| `git diff --check` | Passed. | observed |
| `pnpm exec prettier --check sdk/src/planning-folder.ts sdk/src/planning-folder.test.ts sdk/src/types.ts apps/api/src/modules/delivery/delivery.plan-import.ts apps/api/src/modules/divery/delivery.plan-import.test.ts apps/api/src/modules/plans/index.ts` | All matched files passed. | observed |
| SDK and API type checks | Not run: explicitly prohibited. | not run |

## Out-of-scope edits

`sdk/src/types.ts` is outside scopePaths but required to expose the new response contract and allow the oversized document to reach the importer. This report is explicitly required by the brief.

## Not done

- File an Issue for the missing secret scan and share the CLI scanner through an appropriate package boundary; reject detected secrets in the API.
- Update the forbidden CLI and MCP summary call sites to pass the document result and skipped count.
- Run database integration verification when explicitly authorized and a suitable database is available; 06a persistence also remains unverified.

## Notes for the orchestrator

The formatter's new fourth argument is optional for existing callers. A route request larger than 1 MB is rejected before per-document results can be returned. No database commands, containers, migrations, or SDK/API type checks were run.

## Orchestrator review (attempt 1)

Accepted with two recorded gaps, both allowed or forced by the brief. Observed: SDK planning-folder tests 9 passed; API plan-import tests 21 passed (document store mocked); diff stays in scope except `sdk/src/types.ts` (explained). Database persistence of imports was not run.

- No secret scan (the brief permits storing without one when none can be reused, with an Issue). The CLI helper `redactSecrets` is private to `cli`; sharing it needs its own change. **Follow-up: file an Issue; until then imported documents are stored unscanned.**
- CLI and MCP still call `formatPlanImportSummary` with three arguments, so their summaries omit document counts. **Follow-up: brief 06c (MCP) and 06d (CLI) must pass the document result; add it to their Confirm-first lists before launch.**
