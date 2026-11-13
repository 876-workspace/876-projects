---
id: D12
status: accepted
date: 2026-11-13
---

# D12: Every file of the folder is stored in 876; the extra files become Plan documents

## Context

`parsePlanningFolder` (`sdk/src/planning-folder.ts`) turns `plan.md`, `briefs/`, `decisions/` and `reports/` into records, ignores `tools/`, and collects every other file into `attachments` (line 422). Nothing reads `attachments`: `apps/api/src/modules/delivery/delivery.plan-import.ts` has no reference to it. So `runbook.md`, `guidance/`, `research/`, `verification/` and `references/` are dropped on import. If the folder is then removed from the repository (D11), that content is lost.

## Decision

- New entity `PlanDocument`: `id`, `tenantId`, `planId`, `kind` (`runbook`, `guidance`, `research`, `verification`, `reference`, `other`), `path` (inside the folder), `title` (first heading, else the file name), `body`, `contentHash`, `byteSize`, `createdAt`, `updatedAt`. Unique on `(planId, path)`.
- The kind is derived from the path (`guidance/planning-records.md` §7).
- `plan_import` upserts one `PlanDocument` per attachment by `(planId, path)`; an unchanged `contentHash` is a no-op. Files are never deleted by an import. The summary reports documents created, updated and unchanged.
- Text files only (`.md`, `.txt`, `.json`, `.yaml`, `.yml`, `.csv`), at most 512 KB each and 200 files per plan. A binary file under `references/` is reported in the summary as "not uploaded"; storing binaries through canonical Storage is a follow-up Issue.
- `eight76 plans export` writes documents back to their paths.
- Read access: `plan_documents_list` and `plan_document_get` (read profile). The Plan page lists documents grouped by kind.
- Documents are never part of `brief_context` and never delivered to workers.
- `tools/` stays ignored and is counted in the summary.

## Why

"Written in the codebase, then uploaded" is only safe if the upload is complete. A separate entity keeps the records model unchanged and gives Decisions something to cite (D13).

## Rejected

- Docs pages for these files: Docs describe the software as it exists; a runbook or a research note describes one delivery.
- `PlanArtifact`: it is the versioned interactive-HTML artifact of a Visual Plan (`collaboration-portal.prisma`), with publish and pin semantics these files do not need.
- Appending the files to the Plan body: one research file can be longer than the plan.
