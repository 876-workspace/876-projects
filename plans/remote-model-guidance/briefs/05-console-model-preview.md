# Phase 05 — Console model-aware preview (876 monorepo)

**Depends on:** Phases 03 and 04. **Paths:** same Console and `packages/projects-hosted` locations.

## Steps
1. Extend the existing preview client/action/UI with: `models[]` (1-8, catalog selector), `harnessKey`, `role`, `workIntent`, `channel` (canary | stable). Call the existing `guidance.resolve` with `model` per selected model; one failed model must not discard the others.
2. Per model show: requested string, canonical key, developer, family, `MODEL_UNRESOLVED` warning if any; matched guides in **delivery order** with match level (`modelMatch`, plus `matchedBy` overlap badge), revision number, enforcement, card summary, and "View full published instructions" (body of the applicable revision via the Phase 03 read).
3. Multi-model comparison: matrix of guides × models (✓ + level) so provider-wide guides visibly hit Gemini and miss Anthropic.
4. Overlap panel: for each model, list guides matched through more than one selector or via multiple artifacts, with a note that order does not resolve contradictions.
5. Label clearly: "Published <channel> revisions. Drafts are not live." A guide whose latest revision is an unpublished draft shows its published revision (or "not published") — never the draft.
6. No exposure is recorded by preview.

## Tests
Same inputs → preview result equals runtime resolver result (slugs, revisions, order) using a shared fixture (#13); canary vs stable pick respective revisions (#14); multi-model partial failure; draft never shown as live; unknown model warning.

## Done when
Preview accurately explains what each selected model would receive; report includes screenshots or "could not run here".
