---
size: medium
parent: 06-plan-documents
dependsOn:
  - 06a-plan-document-entity
scopePaths:
  - sdk/src/planning-folder.ts
  - sdk/src/planning-folder.test.ts
  - apps/api/src/modules/delivery/delivery.plan-import.ts
  - apps/api/src/modules/delivery/delivery.plan-import.test.ts
  - apps/api/src/modules/plans/index.ts
forbiddenPaths:
  - apps/api/prisma
  - cli
  - mcp
---

# Phase 6b: Import documents

Size: M. Worker: **Sonnet, effort medium** (import writes). Parent: `06-plan-documents.md`. Depends on: 06a accepted.

## Goal

The folder parser classifies every file that is not a plan, brief, decision or report as a document of a kind, and the import stores each one, changing nothing when a file is unchanged. Proven by the SDK and API tests below.

## Confirm first (orchestrator, before launch)

- Read `importPlanningFolder` in `apps/api/src/modules/delivery/delivery.plan-import.ts` (line 248) in full. State here: where the Plan is created or found, the transaction boundaries, the shape of the import result and its summary, and how a dry run is handled.
- The secret scan used by the repository-instructions importer (preferences plan, Phase 11): its function name and module. If none can be reused, this brief stores documents without a scan and the gap is filed as an Issue; say which here.
- The type of the files the API receives (`{ path, content }[]`) and the request size limit of the import route.

## Context

- `sdk/src/planning-folder.ts`: `parsePlanningFolder(files)` (line 183) returns `{ plan, manifest, briefs, decisions, reports, attachments, problems }`. Files under `tools/` are skipped (line 198). Any file that is not `plan.md`, `manifest.json`, or under `briefs/`, `chunks/`, `decisions/`, `reports/` is pushed to `attachments` (line 422). `formatPlanImportSummary` (line 505) renders the summary.
- `upsertPlanDocument` and the constants from 06a.
- `plans/software-definitions-and-planning-defaults/guidance/planning-records.md` §7: the kinds, the classification by path and the two summary lines.

## Decisions that apply

- **D12**: quoted in the index. "A binary file under `references/` is reported in the summary as 'not uploaded'."

## Contracts

```ts
// sdk/src/planning-folder.ts
export type ParsedDocument = { path: string; kind: PlanDocumentKind; title: string; content: string }
export type ParsedFolder = { …; documents: ParsedDocument[]; skippedTools: number }   // `attachments` is removed
export function planDocumentKindForPath(path: string): PlanDocumentKind
```

The import result gains `documents: { created: number; updated: number; unchanged: number; notUploaded: Array<{ path: string; reason: string }> }` and `skippedTools: number`.

## Steps

1. **Parser.** Replace `attachments` with `documents`. `planDocumentKindForPath`: `runbook.md` → `runbook`; `guidance/` → `guidance`; `research/` → `research`; `verification/` → `verification`; `references/` → `reference`; anything else → `other`. `title` is the first Markdown heading of the file, else the file name without its extension. Count files under `tools/` in `skippedTools`. Update every reader of `attachments` (`grep -rn "attachments" sdk/src/planning-folder.ts cli/src/plans.ts`).
2. **Limits.** A document whose content exceeds `PLAN_DOCUMENT_MAX_BYTES`, or whose path does not end in `.md`, `.txt`, `.json`, `.yaml`, `.yml` or `.csv`, goes to `notUploaded` with the reason `Larger than 512 KB.` or `Not a text file.` When the folder has more than `PLAN_DOCUMENT_MAX_COUNT` documents, the ones beyond the limit in path order go to `notUploaded` with `More than 200 documents.`
3. **Scan.** Run the secret scan named under "Confirm first" on each document body. A hit puts the document in `notUploaded` with the reason `Looks like it contains a secret.` and stores nothing for it.
4. **Import.** In `importPlanningFolder`, after the Plan exists and inside the same write path as its other records, call `upsertPlanDocument` for each remaining document and count the three outcomes. A dry run counts without writing. Never delete a document that is absent from the folder.
5. **Summary.** `formatPlanImportSummary` adds the two lines of `guidance/planning-records.md` §7, and one line per `notUploaded` entry: `Not uploaded: {path}. {reason}`.

## Tests

- Parser: the folder `plans/software-definitions-and-planning-defaults` (read from disk in the test) gives documents for `runbook.md` and the three `guidance/` files with the right kinds and titles, and no `attachments` key.
- Parser: a file under `tools/` is counted, not listed.
- Import: a first import creates the documents; a second reports them `unchanged` and writes no row (assert `updatedAt` is unchanged); changing one file reports one `updated`.
- Import: a 600 KB document and a `.png` path are in `notUploaded` and not stored; the rest of the import succeeds.
- Import: a dry run reports counts and stores nothing.
- Import: removing a file from the folder and importing again leaves its document in place.

## Verification

```bash
pnpm --filter @876/projects exec vitest run src/planning-folder.test.ts
pnpm --filter @876/projects-api exec vitest run src/modules/delivery/delivery.plan-import.test.ts
pnpm test:api:delivery-db
```

## Report

`plans/software-definitions-and-planning-defaults/reports/06b-import-documents-report.md`.
