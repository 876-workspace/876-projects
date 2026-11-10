# Phase 04 — Console model targeting (876 monorepo)

**Repo:** `876-workspace/876`. **Paths:** `apps/console/src/app/(app)/apps/[slug]/guidance/`, `apps/console/src/features/apps/guidance/`, `packages/projects-hosted/src/guidance-admin.ts`.

## Steps
1. Advance the pinned Projects SDK to the Phase 03 commit (record old/new SHA; reinstall with pnpm; check no unrelated SDK drift breaks the build).
2. Catalog access: use the existing AI catalog SDK resources/endpoints (`ai_catalog_models_list`-equivalent) through `guidance-admin.ts` with operator authorization. Only if Phase 01 found none, add the minimum read-only operator-authorized surface. No Server-Guidance-specific catalog.
3. In the existing editor, when `kind = model-guide` show a **Model targeting** section:
   - Developers: multi-select. Families: searchable multi-select (accept typed trailing-`*`). Models: searchable multi-select showing display name, storing canonical key, with developer and family on each option.
   - "Add key manually" for newly registered models.
   - Selected-target summary and the text: *"Applies to models matching ANY selection. Role, harness and work-intent restrictions narrow further."*
   - Existing role/harness/work-intent restrictions stay.
4. Validation: require ≥1 selector; unknown/uncatalogued keys → visible warning (not blocking); do not reject a saved guide whose model left the catalog (show "retired from catalog"). Normalize developer keys to lower case (D5).
5. Preserve multi-selection across revisions (load from the latest revision's applicability; saving a new revision sends all three arrays).
6. List: columns name, kind, targets (developer/family/model chips), published state, stable and canary revision, last modified, active/retired. Filters for developer, family, model (model-guide only). Non-model guidance rows unchanged.
7. Concurrency: saves send the expected revision/version; a conflict shows a reload prompt, never overwrites (verify existing behavior; add test).
8. Permission: all mutations go through existing operator-authorized actions; denied operators see read-only/no actions and the server rejects regardless.

## Tests
Catalog-backed options render developer/family; selection persists across revision save; ≥1-selector validation; unknown-key warning; list filters; version-conflict; permission denied (#11, #12, #15, #16).

## Done when
Editor saves developer-wide and multi-model guides; observed via component/action tests and a manual draft in a dev Console if available (else "could not run here").
