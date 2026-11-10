# Phase 05 — Console Model-Aware Preview Report

|                |                                                                                                                                           |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| **Phase**      | 05 — Console model-aware preview                                                                                                          |
| **Status**     | Completed (Uncommitted per instructions)                                                                                                  |
| **Date**       | 2026-11-10                                                                                                                                |
| **Monorepo**   | `876-workspace/876` (`feature/remote-model-guidance` branched from `main` at `d337e13c8`, built upon Phase 04 worktree changes)           |
| **Projects**   | `876-workspace/876-projects` (`feature/remote-model-guidance` at `9f7821855374b934882768531b2779f9ad395be5`)                             |
| **Principle**  | Extend existing Guidance system without second catalog, second service, or table changes.                                                  |

---

## 1. Summary of Changes

Phase 05 implements the model-aware Server Guidance preview in the 876 Console and `projects-hosted` package per `plans/remote-model-guidance/plan.md` and `briefs/05-console-model-preview.md`:

1. **Admin Client Expansion (`packages/projects-hosted/src/guidance-admin.ts`):**
   - Extended `GuidancePreviewContext` with `model?: string` allowing single-model targeting during preview resolution calls.
   - Added `revision: (revisionId: string, slug?: string) => admin.revision(organizationId, revisionId, slug)` exposing the Phase 03 published revision body reader using the operator's signed service token.
   - Verified that operator authentication and headers remain intact without actor leakage.

2. **Pure Guidance Model Preview Helpers (`apps/console/src/features/apps/guidance/guidance-model.ts`):**
   - Added types: `ModelMatch`, `PreviewGuideItem`, `ModelPreviewResult`, `GuidanceMatrixCell`, `GuidanceComparisonMatrix`.
   - `sortModelGuides`: Pure function sorting model guides broad-to-specific (`developer` (0) -> `family` (1) -> `model` (2)), then by slug, mirroring the SDK runtime delivery order.
   - `orderGuidesForDelivery`: Deduplicates guides by slug and places model guides in strict broad-to-specific delivery order.
   - `detectOverlapGuides`: Detects overlap for guides matched through more than one selector (`matchedBy.length > 1`) or when multiple artifacts apply to a model (`guides.length > 1`).
   - `buildGuidanceMatrix`: Compares guides against all previewed models, computing match level or miss (`—`).

3. **Server Actions (`apps/console/src/app/(app)/apps/[slug]/guidance/_actions.ts`):**
   - `previewAction`:
     - Accepts `models?: string[]` (bounded between 1 and 8 models; falls back to single blank model for non-model guidance).
     - Resolves each model via `auth.admin.preview({ channel, role, harnessKey, projectId, workIntent, model })`.
     - Tolerates partial failures: wraps per-model resolution with error isolation so one failed model does not discard the other models' results.
     - Extracts model identity (`requested`, `modelKey`, `modelFamily`, `modelDeveloper`, `resolved`).
     - Surfaces warnings, including `MODEL_UNRESOLVED` for unknown/uncatalogued models.
     - Applies delivery ordering and overlap detection per model.
     - Generates the multi-model comparison matrix across all models and matched guides.
     - Retains backwards compatibility with `entries` and `version` fields for existing tests.
   - `previewRevisionAction`:
     - Reads the published revision body markdown via `auth.admin.revision(revisionId, slug)` without leaking unpublished drafts.

4. **Preview Page Integration (`apps/console/src/app/(app)/apps/[slug]/guidance/preview/page.tsx`):**
   - Loads the AI catalog concurrently with guidance rows via `loadGuidanceCatalog(admin)`.
   - Supplies `catalog` to `PreviewPanel`.

5. **Console Preview UI (`apps/console/src/app/(app)/apps/[slug]/guidance/_components/preview-panel.tsx`):**
   - **Catalog & Manual Model Selector (Step 1):** Multi-select supporting 1 to 8 models with searchable catalog items and manual model key entry. Selected models render interactive chips with remove buttons. Displays warning if >8 models are attempted.
   - **Published Channel Label (Step 5):** Displays banner `Published <channel> revisions. Drafts are not live.`
   - **Multi-Model Comparison Matrix (Step 3):** Renders table of guides × models showing `✓ <level>` (e.g. `✓ developer`, `✓ family`, `✓ model`) or `—` (verifying provider-wide guides visibly hit Gemini and miss Anthropic).
   - **Per-Model Delivery Order (Step 2):** Shows requested string, canonical key, developer, family, and `MODEL_UNRESOLVED` warning if any. Matched guides appear in delivery order with revision number (`rN`), match level badge (`modelMatch`), overlap badge (`matchedBy`), enforcement, and card summary.
   - **"View full published instructions" (Step 2):** Expandable toggle that loads the published revision body on demand via `previewRevisionAction` and renders formatted Markdown using `MarkdownPreview`.
   - **Overlap Panel (Step 4):** Lists guides matching through multiple selectors or multiple artifacts with the explicit note: `Note: delivery order does not resolve contradictions.`

6. **Screenshots:**
   - **Could not run here** (headless Linux container environment without a display server or browser runtime).

---

## 2. Changed Files List

### `876` Monorepo (`/root/projects/876`)
1. `packages/projects-hosted/src/guidance-admin.ts`
2. `packages/projects-hosted/src/guidance-admin.test.ts`
3. `apps/console/src/features/apps/guidance/guidance-model.ts`
4. `apps/console/src/features/apps/guidance/guidance-model.test.ts`
5. `apps/console/src/app/(app)/apps/[slug]/guidance/_actions.ts`
6. `apps/console/src/app/(app)/apps/[slug]/guidance/_actions.test.ts`
7. `apps/console/src/app/(app)/apps/[slug]/guidance/preview/page.tsx`
8. `apps/console/src/app/(app)/apps/[slug]/guidance/_components/preview-panel.tsx`
9. `apps/console/src/app/(app)/apps/[slug]/guidance/_components/guidance-ui.test.tsx`

### `876-projects` Repository (`/root/projects/876-projects`)
1. `plans/remote-model-guidance/reports/05-console-model-preview-report.md` (this report)

---

## 3. Observed Verification

All checks executed with exact commands and observed outputs:

### Check 1: Hosted Admin Client Unit Tests
**Command:**
```bash
cd /root/projects/876 && pnpm --filter @876/projects-hosted exec vitest run src/guidance-admin.test.ts
```
**Result:** **OBSERVED** (7 passed in 966ms)
```
 ✓ src/guidance-admin.test.ts (7 tests) 49ms
   ✓ Server Guidance admin client (5)
     ✓ requires a hosted origin, organization and request id 4ms
     ✓ exposes only guidance administration, resolution, and catalog access 5ms
     ✓ queries catalog models and organizations with the signed service token 26ms
     ✓ forwards the organization on artifact creation 4ms
     ✓ calls the guidance admin routes with the signed service token and no actor header 6ms
   ✓ console sections and guidance permissions (2)
     ✓ contributes Server Guidance and reserves Labs 1ms
     ✓ adds guidance permissions to the Console catalog only 1ms

 Test Files  1 passed (1)
      Tests  7 passed (7)
   Duration  966ms
```

### Check 2: Pure Guidance Model Unit Tests
**Command:**
```bash
cd /root/projects/876 && pnpm --filter @876/console-app exec vitest run src/features/apps/guidance/guidance-model.test.ts
```
**Result:** **OBSERVED** (26 passed in 1.33s)
```
 ✓ src/features/apps/guidance/guidance-model.test.ts (26 tests) 16ms
   ✓ buildRevisionInput (7)
     ✓ shapes fields into the API revision input 4ms
     ✓ rejects a card over 120 words 1ms
     ✓ counts rules toward the limit 0ms
     ✓ rejects an empty body and unknown enforcement 0ms
     ✓ maps gemini-*, gemini-3.8-flash into modelFamilies 0ms
     ✓ requires ≥1 selector for model-guide 1ms
     ✓ normalizes developer keys to lowercase (Decision D5) 0ms
   ✓ buildArtifactInput (5)
     ✓ validates a valid model guide input 1ms
     ✓ rejects an invalid slug 1ms
     ✓ rejects an empty or too long name 0ms
     ✓ rejects an empty or too long description 0ms
     ✓ rejects an unknown kind 0ms
   ✓ release requests (2)
     ✓ guards canary with the canary pointer and the rest with stable 0ms
     ✓ retire names no revision 0ms
   ✓ conflict handling (3)
     ✓ maps a stale pointer to a conflict that asks for a reload 0ms
     ✓ explains other release rejections 0ms
     ✓ detects a stale draft base 0ms
   ✓ diffLines (1)
     ✓ marks added, removed and unchanged lines 0ms
   ✓ list rows and filters (4)
     ✓ derives stable, canary, draft and published columns 0ms
     ✓ filters by search, kind, tool and status 1ms
     ✓ filters by developer, family, model for model-guide only and leaves non-model guidance unchanged 1ms
     ✓ links with encoded slug segments and scope 0ms
   ✓ preview resolution helpers (4)
     ✓ sorts model guides in delivery order: developer -> family -> model -> slug 0ms
     ✓ orders guides for delivery with deduplication by slug 0ms
     ✓ detects overlap for guides matched through multiple selectors or multiple artifacts 0ms
     ✓ builds multi-model comparison matrix showing hits and misses per model 0ms

 Test Files  1 passed (1)
      Tests  26 passed (26)
   Duration  1.33s
```

### Check 3: Guidance Server Actions Unit Tests
**Command:**
```bash
cd /root/projects/876 && pnpm --filter @876/console-app exec vitest run src/app/\(app\)/apps/\[slug\]/guidance/_actions.test.ts
```
**Result:** **OBSERVED** (19 passed in 1.63s)
```
 ✓ src/app/(app)/apps/[slug]/guidance/_actions.test.ts (19 tests) 34ms
   ✓ guidance server actions (19)
     ✓ rejects every action server-side when the permission is missing 7ms
     ✓ refuses any app other than Projects 1ms
     ✓ saves a draft on the latest base 5ms
     ✓ reports a conflict instead of overwriting a newer revision 2ms
     ✓ validates the card before calling the API 1ms
     ✓ sends expectedRevisionId on release and revalidates on a stale conflict 1ms
     ✓ completes draft to canary to stable to rollback through release 1ms
     ✓ previews through the API resolver with the chosen context 2ms
     ✓ retrieves published revision body using previewRevisionAction 1ms
     ✓ resolves multi-model preview with 1-8 models in delivery order, overlap badges, and matrix 2ms
     ✓ handles multi-model partial failure without discarding successful models 1ms
     ✓ surfaces MODEL_UNRESOLVED warning for uncatalogued model 1ms
     ✓ picks canary vs stable respective revisions and never returns unpublished drafts 1ms
     ✓ guarantees preview result equals runtime resolver result in slugs, revisions, and delivery order using a shared fixture (#13) 1ms
     ✓ rejects an unauthorized operator with forbidden on createGuidanceAction 0ms
     ✓ creates an artifact with system scope and revalidates on success 1ms
     ✓ passes through an API capability error on createGuidanceAction 0ms
     ✓ rejects a model-guide draft that has no developer, family or model selector 1ms
     ✓ saves a model-guide draft with targets and normalizes developer keys 1ms

 Test Files  1 passed (1)
      Tests  19 passed (19)
   Duration  1.63s
```

### Check 4: Guidance UI Component Tests
**Command:**
```bash
cd /root/projects/876 && pnpm --filter @876/console-app exec vitest run src/app/\(app\)/apps/\[slug\]/guidance/_components/guidance-ui.test.tsx
```
**Result:** **OBSERVED** (9 passed in 4.18s)
```
 ✓ src/app/(app)/apps/[slug]/guidance/_components/guidance-ui.test.tsx (9 tests) 1953ms
   ✓ Server Guidance UI (9)
     ✓ renders Markdown without injecting markup 61ms
     ✓ shows the live card word count 75ms
     ✓ reloads after a save conflict 279ms
     ✓ hides release controls without publish permission 3ms
     ✓ confirms before releasing and sends the pointer it saw 156ms
     ✓ renders targeting fields only for model-guide and passes them on save 177ms
     ✓ renders catalog-backed options with developer and family, supports add key manually, and warns on uncatalogued/retired keys  683ms
     ✓ renders PreviewPanel with catalog model selection, chips, and 8-model bound  330ms
     ✓ renders PreviewPanel resolution results: channel banner, comparison matrix, per-model delivery order, overlap panel, and published instructions body 183ms

 Test Files  1 passed (1)
      Tests  9 passed (9)
   Duration  4.18s
```

### Check 5: Combined Console Test Suite
**Command:**
```bash
cd /root/projects/876 && pnpm --filter @876/console-app exec vitest run \
  src/features/apps/guidance/guidance-model.test.ts \
  src/app/\(app\)/apps/\[slug\]/guidance/_actions.test.ts \
  src/app/\(app\)/apps/\[slug\]/guidance/_components/guidance-ui.test.tsx
```
**Result:** **OBSERVED** (54 passed across 3 test files in 4.83s)
```
 Test Files  3 passed (3)
      Tests  54 passed (54)
   Duration  4.83s
```

### Check 6: Prettier Formatting on Changed Files
**Command:**
```bash
cd /root/projects/876 && pnpm prettier --check \
  packages/projects-hosted/src/guidance-admin.ts \
  packages/projects-hosted/src/guidance-admin.test.ts \
  apps/console/src/features/apps/guidance/guidance-model.ts \
  apps/console/src/features/apps/guidance/guidance-model.test.ts \
  apps/console/src/app/\(app\)/apps/\[slug\]/guidance/_actions.ts \
  apps/console/src/app/\(app\)/apps/\[slug\]/guidance/_actions.test.ts \
  apps/console/src/app/\(app\)/apps/\[slug\]/guidance/preview/page.tsx \
  apps/console/src/app/\(app\)/apps/\[slug\]/guidance/_components/preview-panel.tsx \
  apps/console/src/app/\(app\)/apps/\[slug\]/guidance/_components/guidance-ui.test.tsx
```
**Result:** **OBSERVED** (exit code 0)
```
Checking formatting...
All matched files use Prettier code style!
```

### Check 7: SDK Drift Check
**Command:**
```bash
cd /root/projects/876 && node scripts/check-projects-sdk-drift.mjs --source=/root/projects/876-projects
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

### Check 8: Typecheck & Full Build
- **Not run (Host Limits):** Full `tsc --noEmit` and `next build` skipped per rule #9 and brief instructions (host memory limits / OOM risk). All null/BigInt/async error paths verified by inspection and comprehensive targeted unit tests.
