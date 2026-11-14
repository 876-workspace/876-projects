# Phase 6: Plan documents (index)

Every file of a planning folder is stored in 876. `runbook.md` and the files under `guidance/`, `research/`, `verification/` and `references/`, which the import drops today, become documents of the Plan.

## Decisions that apply

- **D12**: "New entity `PlanDocument`… Unique on `(planId, path)`… `plan_import` upserts one `PlanDocument` per attachment… an unchanged `contentHash` is a no-op. Files are never deleted by an import… Text files only… at most 512 KB each and 200 files per plan… Documents are never part of `brief_context` and never delivered to workers… `tools/` stays ignored and is counted in the summary."
- **D10**: the layout, including the amendment that a repository's own planning layout is followed where one exists.
- **D11**: the folder is uploaded when the plan is written, after each accepted phase and at completion.

## Child briefs

| Brief | What | Worker |
| ----- | ---- | ------ |
| `06a-plan-document-entity.md` | The `PlanDocument` model, its migration and repository | Gemini Flash High |
| `06b-import-documents.md` | The folder parser classifies documents; the import stores them | **Sonnet, effort medium** |
| `06c-api-sdk-and-tools.md` | Routes, SDK methods, `plan_documents_list`, `plan_document_get`, the new `plan_import` description | Gemini Flash High |
| `06d-cli-collect-and-export.md` | The CLI collects every text file of the folder and writes documents back on export | Gemini Flash High |
| `06e-plan-page-documents.md` | The Plan page lists documents by kind | Gemini Flash High |

Order: 06a, 06b, 06c, 06d, 06e.

## Done when

Importing `plans/preferences-and-planning-records` stores its runbook, guidance, research and review files as documents; a second import reports them unchanged; export writes them back byte for byte; the Plan page lists them.
