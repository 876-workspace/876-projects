# Phase 02 — Runtime delivery assurance (876-projects)

**Goal:** A targeted worker demonstrably receives applicable model instructions; failures are visible; applied revisions are recorded. Closes G1, G2, G4, G9, G10.

**Files (expected):** `apps/api/src/modules/guidance/guidance.service.ts`, `guidance.repository.ts` (exposure write if reusable), `apps/api/src/modules/delivery/delivery.context-service.ts`, `delivery.brief-snapshot.ts` (consistent ordering/status), API config for the budget, `mcp/src/guidance-tools.ts` only if status must surface, plus tests beside them.

## Required changes
1. `modelGuidanceForExecution` returns `{ model, guidance, status }` with `status ∈ delivered | none | unresolved | disabled | failed`. Remove the blanket silent `catch`; map errors to `failed` (log with context, never throw into Brief Context). `unresolved` = catalog could not identify the model (`MODEL_UNRESOLVED`); `disabled` = capability off (Community); `none` = resolved but no guides. Update every caller (`delivery.context-service.ts` L1079, `delivery.brief-snapshot.ts` L149) and their types.
2. `formatModelGuidance` takes enforcement into account:
   - **mandatory:** inline the published Markdown body of the applicable revision (fetch by `revisionId` through the existing guidance detail/repository path — not a new store), under `## Required instructions for your model (<model>)`, each headed `slug@r<N>`.
   - Inline budget `MODEL_GUIDANCE_INLINE_CHARS` (default 6000) shared across mandatory guides in broad→specific order. A guide that does not fit is **not truncated**: emit `REQUIRED before starting: call guidance_get("<slug>")` and add warning `MODEL_GUIDANCE_OVERFLOW` to the payload.
   - **recommended/optional:** keep compact (card summary + rules) with the existing fetch line, now with `slug@rN`.
3. When status is `unresolved`, `failed` or `disabled`-with-guides-expected (`disabled` stays silent in Community), emit one line: `Model guidance unavailable (<status>); call guidance_resolve with your model if guidance is required.` `none` stays silent. A failed lookup is never rendered as "no guides".
4. Record delivery: for each revision actually emitted with an `executionId`, write one `GuidanceExposure` (idempotent per execution + revision) at the point the text is returned. Reuse the existing model/repository; add an additive migration only if the unique key is missing (D6).
5. Keep `channel: 'stable'`, `role: 'worker'` (D1, D2). Document in a code comment why.
6. Confirm each model-guide appears once (artifact dedupe) and order developer → family → model → slug in both snapshot and context payloads.

## Tests (must fail before, pass after)
- Gemini execution gets Gemini-targeted guide; Claude execution gets Anthropic-wide guide while the Run's orchestrator Execution uses another provider (#17, #18).
- Mandatory guide body is present in `brief_context` text; recommended guide body is not.
- Overflow: oversized mandatory guide yields required-retrieval line + `MODEL_GUIDANCE_OVERFLOW`, no truncated body.
- Repository throw → status `failed`, notice emitted, Brief Context still succeeds, no guides leaked.
- Unresolved model → `unresolved` notice, no invented attribution.
- Gateway-served Claude id resolves developer `anthropic`; gateway name is not the developer (G10).
- `modelGuidance=false` (Community) → `disabled`, nothing delivered (#24).
- Exposure written once per delivered revision, not for guides not emitted.
- Delegation target via `guidanceResolve({targets:[{model}]})` uses the target model, never the caller's (#19, G9).

## Done when
Report shows the tests above observed passing (API unit + `pnpm test:api:delivery-db` or "could not run here"), a sample `brief_context` excerpt for each status, and the exposure rows observed.
