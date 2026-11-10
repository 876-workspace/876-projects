# Phase 04 — Console Model Targeting Report

|                |                                                                                                                                           |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| **Phase**      | 04 — Console model targeting                                                                                                              |
| **Status**     | Completed (Uncommitted per instructions)                                                                                                  |
| **Date**       | 2026-11-10                                                                                                                                |
| **Monorepo**   | `876-workspace/876` (`feature/remote-model-guidance` branched from `main` at `d337e13c8`)                                                 |
| **Projects**   | `876-workspace/876-projects` (`feature/remote-model-guidance` at `9f7821855374b934882768531b2779f9ad395be5`)                             |
| **SDK Pin**    | Advanced from `e4a1e112cf68bc2d89502f0e3e8572e7e454b42e` to `9f7821855374b934882768531b2779f9ad395be5` (`projects-sdk-7f6ff4d79c5f5918.tgz`) |
| **Principle**  | Extend existing Guidance system and Console routes without new tables or second catalog.                                                  |

---

## 1. Summary of Changes

Phase 04 implements model targeting in the 876 Console for Server Guidance per `plans/remote-model-guidance/plan.md` and `briefs/04-console-model-targeting.md`:

1. **SDK Pin Advancement:**
   - Switched to new branch `feature/remote-model-guidance` from `main` in `876` monorepo.
   - Pinned SDK advanced from `e4a1e112cf68bc2d89502f0e3e8572e7e454b42e` to commit `9f7821855374b934882768531b2779f9ad395be5` using `scripts/import-projects-sdk.mjs --source=/root/projects/876-projects`.
   - Updated `vendor/projects-sdk/provenance.json` (`artifactSha256: 7f6ff4d79c5f59183a2954104da90d1b1df29d7b8089ed093ff486fa8042c3df`).
   - Updated `projects/pin.json` and package consumers (`packages/projects-hosted`, `packages/projects-portal`, `packages/projects-finance`).
   - Enhanced `scripts/import-projects-sdk.mjs` to keep all three SDK consumers in sync on future imports.
   - Verified zero SDK drift via `scripts/check-projects-sdk-drift.mjs`.

2. **Catalog Read Access via `guidance-admin.ts`:**
   - Added `catalogModels` and `catalogOrganizations` methods to `createGuidanceAdminClient` in `packages/projects-hosted/src/guidance-admin.ts`, consuming `client.delivery.catalog.models` and `client.delivery.catalog.organizations` with operator service credentials.
   - Added unit tests in `packages/projects-hosted/src/guidance-admin.test.ts` verifying endpoints and signed token headers without actor header leakage.
   - Added `loadGuidanceCatalog` helper in `apps/console/src/app/(app)/apps/[slug]/guidance/_lib/guidance-data.ts`.

3. **Console Editor Model Targeting Section:**
   - In `apps/console/src/app/(app)/apps/[slug]/guidance/_components/guidance-editor.tsx`, when `kind === 'model-guide'`:
     - **Developers:** multi-select checkbox options from catalog organizations, plus text field.
     - **Families:** searchable multi-select with suggestions from catalog model families and wildcard patterns (`gemini-*`, `claude-*`, `gpt-*`), supporting typed trailing-`*` additions.
     - **Models:** searchable multi-select showing display name, storing canonical key, displaying `developerOrgKey` and `family` on each option.
     - **Add key manually:** dedicated input and button to register uncatalogued or newly registered model keys.
     - **Selected-target summary:** interactive chips for developers, families, and models with remove buttons, rendering `(retired from catalog)` and `(uncatalogued)` tags where appropriate.
     - **Match-any notice:** displays exact text `Applies to models matching ANY selection. Role, harness and work-intent restrictions narrow further.`
     - **Non-model applicability:** existing role, harness, work-intent, path, and error code restrictions remain intact.

4. **Validation & Normalization (Decision D5):**
   - Enforces ≥1 selector (at least one developer, family, or model) on `buildRevisionInput` for `kind: 'model-guide'`, both in client UI and in `saveDraftAction` server action.
   - Developer keys are normalized to lowercase on save (`modelDevelopers.map(k => k.toLowerCase())`).
   - Unknown or uncatalogued keys trigger a visible warning notice (`Callout`) but do not block draft save.
   - Models retired from the catalog are flagged as `(retired from catalog)` without blocking saving.

5. **Multi-Selection Preservation:**
   - Latest revision applicability arrays (`modelDevelopers`, `modelFamilies`, `models`) load into editor state on mount and preserve selections across saves.

6. **List Table Enhancements & Filters:**
   - In `apps/console/src/app/(app)/apps/[slug]/guidance/page.tsx`:
     - Added `Targets` column displaying chips/badges for developers (`dev:<key>`), families (`fam:<key>`), and models (`<key>`) for `model-guide` rows, and `-` for non-model guidance.
     - Added dropdown filters for `Developer`, `Family`, and `Model`.
     - `filterGuidance` in `guidance-model.ts` narrows `model-guide` rows matching active filters while leaving non-model guidance rows unaffected when targeting filters are empty.

7. **Concurrency & Authorization:**
   - Draft saves send `baseRevisionId` with optimistic concurrency; stale bases trigger `conflict` error and prompt page reload (`router.refresh()`).
   - Server actions enforce operator permissions (`guidance.draft`, `guidance.publish`). Denied operators receive read-only views with disabled controls.

---

## 2. Exact List of Changed Files

### `876` Monorepo (`/root/projects/876`)
1. `packages/projects-hosted/src/guidance-admin.ts`
2. `packages/projects-hosted/src/guidance-admin.test.ts`
3. `packages/projects-hosted/package.json`
4. `packages/projects-portal/package.json`
5. `packages/projects-finance/package.json`
6. `projects/pin.json`
7. `scripts/import-projects-sdk.mjs`
8. `vendor/projects-sdk/provenance.json`
9. `vendor/projects-sdk/projects-sdk-7f6ff4d79c5f5918.tgz` (new archive)
10. `vendor/projects-sdk/projects-sdk-ac742a8c607025e2.tgz` (removed archive)
11. `pnpm-lock.yaml`
12. `apps/console/src/features/apps/guidance/guidance-model.ts`
13. `apps/console/src/features/apps/guidance/guidance-model.test.ts`
14. `apps/console/src/app/(app)/apps/[slug]/guidance/_lib/guidance-data.ts`
15. `apps/console/src/app/(app)/apps/[slug]/guidance/_actions.ts`
16. `apps/console/src/app/(app)/apps/[slug]/guidance/_actions.test.ts`
17. `apps/console/src/app/(app)/apps/[slug]/guidance/_components/guidance-editor.tsx`
18. `apps/console/src/app/(app)/apps/[slug]/guidance/_components/guidance-ui.test.tsx`
19. `apps/console/src/app/(app)/apps/[slug]/guidance/page.tsx`
20. `apps/console/src/app/(app)/apps/[slug]/guidance/[...guidanceSlug]/page.tsx`

### `876-projects` Repository (`/root/projects/876-projects`)
1. `plans/remote-model-guidance/reports/04-console-model-targeting-report.md` (this report)

---

## 3. Observed Verification

All checks executed with exact commands and observed results:

### Check 1: SDK Pinned Commit & Drift Verification
**Command:**
```bash
node scripts/check-projects-sdk-drift.mjs --source=/root/projects/876-projects
```
**Result:** **OBSERVED** (exit code 0)
```
pinned: 9f7821855374b934882768531b2779f9ad395be5
main: a00f054207f00351d4c6b638bf41ba91b8fad92f
behind: 0
cloud pinned: 8a059367f81d0002fa8399ef66587aa4fab6f478
cloud main: a00f054207f00351d4c6b638bf41ba91b8fad92f
cloud behind: 2
```

### Check 2: SDK Drift Test Suite
**Command:**
```bash
node --test scripts/check-projects-sdk-drift.test.mjs
```
**Result:** **OBSERVED** (13 passed, 0 failed in 2.95s)
```
✔ check-projects-sdk-drift (2868.295505ms)
ℹ tests 13
ℹ suites 5
ℹ pass 13
ℹ fail 0
```

### Check 3: Hosted Admin Client Unit Tests
**Command:**
```bash
pnpm --filter @876/projects-hosted exec vitest run src/guidance-admin.test.ts
```
**Result:** **OBSERVED** (7 passed in 925ms)
```
 ✓ src/guidance-admin.test.ts (7 tests) 52ms
   ✓ Server Guidance admin client (5)
     ✓ requires a hosted origin, organization and request id
     ✓ exposes only guidance administration, resolution, and catalog access
     ✓ queries catalog models and organizations with the signed service token
     ✓ forwards the organization on artifact creation
     ✓ calls the guidance admin routes with the signed service token and no actor header
   ✓ console sections and guidance permissions (2)
     ✓ contributes Server Guidance and reserves Labs
     ✓ adds guidance permissions to the Console catalog only
 Test Files  1 passed (1)
      Tests  7 passed (7)
```

### Check 4: Guidance Model Pure Unit Tests
**Command:**
```bash
pnpm --filter @876/console-app exec vitest run src/features/apps/guidance/guidance-model.test.ts
```
**Result:** **OBSERVED** (22 passed in 1.42s)
```
 ✓ src/features/apps/guidance/guidance-model.test.ts (22 tests) 19ms
   ✓ buildRevisionInput (7)
     ✓ shapes fields into the API revision input
     ✓ rejects a card over 120 words
     ✓ counts rules toward the limit
     ✓ rejects an empty body and unknown enforcement
     ✓ maps gemini-*, gemini-3.8-flash into modelFamilies
     ✓ requires ≥1 selector for model-guide
     ✓ normalizes developer keys to lowercase (Decision D5)
   ✓ buildArtifactInput (5)
   ✓ release requests (2)
   ✓ conflict handling (3)
   ✓ diffLines (1)
   ✓ list rows and filters (4)
     ✓ derives stable, canary, draft and published columns
     ✓ filters by search, kind, tool and status
     ✓ filters by developer, family, model for model-guide only and leaves non-model guidance unchanged
     ✓ links with encoded slug segments and scope
 Test Files  1 passed (1)
      Tests  22 passed (22)
```

### Check 5: Guidance Server Actions Unit Tests
**Command:**
```bash
pnpm --filter @876/console-app exec vitest run src/app/(app)/apps/[slug]/guidance/_actions.test.ts
```
**Result:** **OBSERVED** (13 passed in 1.52s)
```
 ✓ src/app/(app)/apps/[slug]/guidance/_actions.test.ts (13 tests) 18ms
   ✓ guidance server actions (13)
     ✓ rejects every action server-side when the permission is missing
     ✓ refuses any app other than Projects
     ✓ saves a draft on the latest base
     ✓ reports a conflict instead of overwriting a newer revision
     ✓ validates the card before calling the API
     ✓ sends expectedRevisionId on release and revalidates on a stale conflict
     ✓ completes draft to canary to stable to rollback through release
     ✓ previews through the API resolver with the chosen context
     ✓ rejects an unauthorized operator with forbidden on createGuidanceAction
     ✓ creates an artifact with system scope and revalidates on success
     ✓ passes through an API capability error on createGuidanceAction
     ✓ rejects a model-guide draft that has no developer, family or model selector
     ✓ saves a model-guide draft with targets and normalizes developer keys
 Test Files  1 passed (1)
      Tests  13 passed (13)
```

### Check 6: Guidance UI Component & Integration Tests
**Command:**
```bash
pnpm --filter @876/console-app exec vitest run src/app/(app)/apps/[slug]/guidance/_components/guidance-ui.test.tsx
```
**Result:** **OBSERVED** (7 passed in 3.24s)
```
 ✓ src/app/(app)/apps/[slug]/guidance/_components/guidance-ui.test.tsx (7 tests) 1152ms
   ✓ Server Guidance UI (7)
     ✓ renders Markdown without injecting markup
     ✓ shows the live card word count
     ✓ reloads after a save conflict
     ✓ hides release controls without publish permission
     ✓ confirms before releasing and sends the pointer it saw
     ✓ renders targeting fields only for model-guide and passes them on save
     ✓ renders catalog-backed options with developer and family, supports add key manually, and warns on uncatalogued/retired keys
 Test Files  1 passed (1)
      Tests  7 passed (7)
```

### Check 7: Manual Draft in Dev Console
**Command:**
```bash
curl -s -o /dev/null -w "%{http_code}" http://localhost:3000/ || curl -s -o /dev/null -w "%{http_code}" http://localhost:3001/ || echo "not running"
```
**Result:** **COULD NOT RUN HERE** (Dev Console web server is not running on local loopback).

### Check 8: Whole-Harness Typechecks & Build Checks
**Result:** **NOT RUN** (Forbidden by Shared Rule 9: no full-repo `tsc --noEmit`, no `next build` to prevent host OOM).
