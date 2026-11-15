# Report: Phase 18 Cherry-Pick Merge Resolution

## 1. Summary

Resolved all 11 conflicted files from cherry-picking `541f37a4` (Phase 18, delivery insights) onto `feature/releases-and-shared-rules` (`94f6e3ce`, which includes Phase 10, release notes), keeping both sides' additions intact and leaving the working tree uncommitted (`CHERRY_PICK_HEAD` preserved).

## 2. Resolved Files

1. `mcp/src/format.ts` — Kept `formatReleaseNotesContext` and closed `formatReleaseNotesUpdate` cleanly with `].join('\n')\n}`, then kept `formatDeliveryReport` as a separate whole function.
2. `mcp/src/handlers.releases.ts` — Untangled interleaved function headers/bodies into three separate functions: `handleReleaseNotesContext`, `handleReleaseNotesUpdate`, and `handleReportDelivery`.
3. `mcp/src/handlers.releases.test.ts` — Kept the combined filter `/^(release_|deployment_|change_entry_|report_shipped|report_delivery)/`, updated the expected `full` profile tool count to `14` (matching the 13 Phase 10 tools + `report_delivery`), and kept all tests from both phases.
4. `mcp/src/schemas.ts` — Untangled interleaved Zod schemas into separate `releaseNotesContextInputSchema`, `releaseNotesUpdateInputSchema`, and `reportDeliveryInputSchema`; exported `releaseNotesContextOutputSchema`, `releaseNotesUpdateOutputSchema`, and `reportDeliveryOutputSchema`; exported `ReleaseNotesContextArgs`, `ReleaseNotesUpdateArgs`, and `ReportDeliveryArgs`.
5. `mcp/src/server.test.ts` — Recounted the registered MCP tools to `229` (228 from Phase 10 + `report_delivery` from Phase 18) in the test title and all count/set-size assertions.
6. `mcp/src/tool-authorization.ts` — Kept both `case 'release_notes_context':` and `case 'report_delivery':` mapped to `'projects.view'` in `requiredReleasePermission`.
7. `mcp/src/tool-definitions.ts` — Registered `release_notes_context`, `release_notes_update`, and `report_delivery` as three separate `server.registerTool(...)` calls.
8. `mcp/src/tool-policy.ts` — Kept `release_notes_context`, `release_notes_update`, and `report_delivery` entries in `MCP_TOOL_POLICY`.
9. `src/app/(app)/projects/[projectId]/releases/[releaseId]/page.tsx` — Kept both `canPublishReleases` and `canEditIssues` passed into `<ReleaseDetailData>` and `<ReleaseDetailView>`, and declared `canEditIssues: boolean` in `ReleaseDetailData`'s parameter destructuring and type signature.
10. `src/features/projects/releases/release-detail-view.tsx` — Kept both `canPublishReleases = false` / `canPublishReleases?: boolean` and `canEditIssues = false` / `canEditIssues?: boolean` on `ReleaseDetailView`.
11. `src/features/projects/releases/release-detail-view.test.tsx` — Kept both Phase 10 tests (`edits, saves, and approves release notes when permitted`, `hides the Approve notes button without releases.publish permission`) and Phase 18 test (`renders Known regressions card when regressions exist`).

## 3. Checks

- `find src/features/projects/releases "src/app/(app)/projects/[projectId]/releases" -name "*.test.*" -o -name "*.spec.*"`
  - **Result**: exited 0
  - **Observed**: found 4 test files under `src/features/projects/releases` (`release-detail-view.test.tsx`, `release-shipped-pill.test.tsx`, `releases-view.test.tsx`, `release-unit-view.test.tsx`) and 0 test files under `src/app/(app)/projects/[projectId]/releases`.
- `npx vitest run src/features/projects/releases`
  - **Result**: passed (exited 0)
  - **Observed**: `Test Files 4 passed (4)`, `Tests 12 passed (12)`.
- `cd sdk && npx vitest run`
  - **Result**: passed (exited 0)
  - **Observed**: `Test Files 217 passed (217)`, `Tests 2106 passed (2106)`.
- `cd mcp && npx vitest run`
  - **Result**: failed (exited 1) — pre-existing `HEAD` failure only
  - **Observed**: `Test Files 1 failed | 82 passed (83)`, `Tests 1 failed | 813 passed (814)`. Both `src/server.test.ts` (229 tools) and `src/handlers.releases.test.ts` (14 tools on `full` profile) passed. The single failure is `src/tool-policy.test.ts > MCP_TOOL_POLICY structure > declares access, capability, and profiles for every entry` (`expected [ 'preferences_resolve', …(11) ] to include 'release_notes_context'`), which is pre-existing on `HEAD` (`94f6e3ce` added `release_notes_context` and `release_notes_update` with `profiles: []` to `mcp/src/tool-policy.ts` without updating `mcp/src/tool-policy.test.ts`, while `541f37a4` added `'report_delivery'`). Left `mcp/src/tool-policy.test.ts` untouched since the failure was not caused by the merge.
- `git diff --check`
  - **Result**: passed (exited 0)
  - **Observed**: no conflict markers or whitespace errors in the working tree.
