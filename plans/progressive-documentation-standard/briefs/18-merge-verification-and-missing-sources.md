---
size: medium
dependsOn:
  - 14-approval-preference-and-readiness
scopePaths:
  - apps/api/src/modules/docs/docs.merge.ts
  - apps/api/src/modules/docs/docs.merge.repository.ts
  - apps/api/src/modules/docs/docs.reconcile.ts
  - apps/api/src/modules/docs/docs.units.ts
  - apps/api/src/modules/docs/docs.units.repository.ts
  - apps/api/src/modules/docs/docs.coverage.ts
  - apps/api/src/modules/docs/__tests__
  - sdk/src/types/docs-units.ts
  - mcp/src/docs-unit-tools.ts
---

# Phase 18: Merge verification and missing sources

Size: M. Worker: **Sonnet, effort medium** (reconciliation correctness). Wave 2, beside Phases 5–7; after Phase 14. Not split.

## Goal

A written page is marked checked against the code (`unitStatus: 'verified'`) when the change that wrote it merges and its sources match the merged code; a page whose source file no longer exists becomes out of date (`stale`) and stops counting as documented. Proven by the reconciliation tests below.

## Confirm first (orchestrator, before launch)

- How post-merge reconciliation is triggered today: `POST …/docs/merge-reconcile` (`docs.routes.ts`), `reconcilePostMerge` in `docs.merge.ts`, and who calls it (a provider webhook, `code_reconcile`, `development_reconcile`, the CLI). Write the callers here. If nothing calls it on a merge in 876's own setup, record that: this brief then also adds the call to the path the orchestrator uses after a merge (`code_reconcile`), and nothing else.
- `canGenerate` in `docs.merge.ts` (line ~150) compares `VERCEL_GIT_COMMIT_SHA ?? GITHUB_SHA` with the merge revision. Production is moving to Netlify, which sets `COMMIT_REF`. Record what the deployed API sets; step 4 adds that variable to the same expression.
- Which pages carry a Run: `docs_write` today stores revisions with `runId: null` and boundary `workspace-observation` when the writer reports no Run. Confirm from `docs.units.repository.ts` whether a Run id reaches the page or the revision when an Execution writes.
- Where coverage decides `documented` (`docs.coverage.ts`) and what it reads.

## Context

- Today nothing sets a written page to `verified` (`grep -rn "unitStatus" apps/api/src/modules/docs` shows `verified` only in `docs.generators.repository.ts`). `reconcilePostMerge` promotes a Run's draft revisions but never changes `unitStatus`.
- Nine PROJ pages cite paths that no longer exist (`src/server/…`, `prisma/…`); coverage reports them documented and none stale.
- `unitStatus` means only "checked against merged code" since Phase 14 (D29); readiness and approval no longer depend on `verified`.

## Decisions that apply

- **D15**: "verified: 'Checked against the code on {date}'; draft: 'Not yet checked against the code'; stale: 'The code changed after this page was checked'."
- **D29**: "`unitStatus` keeps its D02/D15 meaning… Merge reconciliation never publishes a revision that awaits approval."
- **D02**: entity depth `documented` requires that no required page is a stub or stale.

## Steps

1. **Verify on merge.** In `reconcilePostMerge`, for each unit page bound to an entity the merged Run touched (the existing `listRunEntityIds`) or whose source anchors intersect the merge's changed paths: when every source anchor path exists at the merge revision (from the changed-path list plus the stored bindings; a deleted path is a changed path with status `deleted`, confirm the field), set `unitStatus: 'verified'` and record the merge revision and time in the page's publication evidence. Skip pages with a revision awaiting approval.
2. **Stale on missing source.** When any source anchor of a page is reported deleted or renamed away by the merge, set `unitStatus: 'stale'`. When a later write replaces the anchors, the next merge verifies it again.
3. **`docs_check` sees deletions.** When `docs_check` receives changed paths with a deleted status, the pages anchored on them are returned as requirements with reason `source-removed` (add the reason to the requirement reason enum in `sdk/src/types/docs-units.ts`), so the agent rewrites or archives them.
4. **Deployed revision.** Add the Netlify variable confirmed above to the `deployedSha` expression in `docs.merge.ts`.
5. **Coverage.** An entity with a stale page is not `documented`; coverage counts it under its existing stale bucket.

## Tests

- A Run writes a page, its change merges with the page's anchors unchanged: the page becomes `verified`; readiness stays `current`.
- A merge deletes a file a page anchors: the page becomes `stale`; readiness becomes `needs-update`; coverage no longer counts the entity documented.
- A page with a revision awaiting approval is neither verified nor promoted.
- `docs_check` with a deleted path returns a `source-removed` requirement for the page anchored on it.
- With `COMMIT_REF` (or the confirmed variable) equal to the merge revision, `canGenerate` is true.

## Verification

```bash
pnpm --filter @876/projects-api exec vitest run src/modules/docs
pnpm --filter @876/projects-mcp exec vitest run src/docs-unit-tools.test.ts
cd mcp && NODE_OPTIONS=--max-old-space-size=2400 node ../node_modules/typescript/bin/tsc --noEmit
```

DB integration tests run against `876-projects-issues-test-postgres` only; if it is not running, record "could not run here".

## Report

`plans/progressive-documentation-standard/reports/18-merge-verification-and-missing-sources-report.md`.

## Continuation (orchestrator, 2026-11-14): close the end-to-end gap

The first worker (codex, attempt 1) implemented stale coverage, `COMMIT_REF` eligibility, deleted-source requirements in `docs_check`, and reconciliation for trusted recorded deletions and renames, with 33 API and 8 MCP tests passing; its report is `reports/18-merge-verification-and-missing-sources-report.md` (read it first). It stopped because the remaining work crosses into the code module, which this brief's scope did not allow. The scope is now widened for this continuation to also include:

- `apps/api/src/modules/code/code.processor.ts`
- `apps/api/src/modules/code/code.merge-reconciliation.ts`
- their tests under `apps/api/src/modules/code/`

Do exactly this, nothing else:

1. Make the signed GitHub merged-PR webhook path keep each file's provider status (`added`, `modified`, `removed`, `renamed`, with the previous path for renames) and pass `{ path, status, previousPath? }` to `reconcilePostMerge`, instead of flattening to path strings. Keep the old string form working for the manual `POST …/docs/merge-reconcile` caller.
2. Tie the stored change evidence to the exact merge revision (`mergeRevision`/`headRevision` of the event), and have reconciliation use the evidence only when the revision matches; otherwise skip verification and say so in the result.
3. With that evidence, a merge that removes or renames away a page's source marks the page `stale`; a merge whose changed files do not remove its sources marks written pages `verified` ("Checked against the code on {date}"); pages awaiting approval are never touched.
4. Tests: a webhook payload with a removed file makes the page stale; with only modified files it becomes verified; a mismatched revision verifies nothing; the old path-string caller still works; an approval-pending page is untouched.
5. Do not add a Git-tree existence check (record "unchanged anchors are assumed to exist" as a known limitation in the report).
6. Run the vitest files of the touched modules and `src/modules/docs`; append a "Continuation" section to the report with observed commands and results. Do not commit.
