# Remote model-specific AI instructions

|                   |                                                                                                                           |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Status            | Proposed, reviewed and enhanced (2026-11-10). Not started.                                                                 |
| Repositories      | `876-workspace/876` (Console, `packages/projects-hosted`) and `876-workspace/876-projects` (this repo: SDK, API, MCP)      |
| Start point       | Latest `main` in both repos                                                                                               |
| Edition           | Projects **Cloud only**. Standalone Community keeps `modelGuidance` disabled and refuses authoring.                        |
| Admin surface     | 876 Console → Projects → Server Guidance                                                                                  |
| Principle         | Extend the existing Guidance system. No new table, no new service, no second editor, no second catalog.                    |

```
plans/remote-model-guidance/
├── plan.md                      ← this file
├── briefs/
│   ├── 00-shared-rules.md
│   ├── 01-baseline-and-gap-audit.md
│   ├── 02-runtime-delivery-assurance.md   (this repo)
│   ├── 03-resolve-contract-for-preview.md (this repo)
│   ├── 04-console-model-targeting.md      (876 monorepo)
│   ├── 05-console-model-preview.md        (876 monorepo)
│   ├── 06-publication-refresh-e2e.md
│   └── 07-tests-and-docs.md
└── reports/                     ← one report per phase: NN-<slug>-report.md
```

## 1. Goal

An authorized Console operator creates, drafts and publishes Markdown instructions targeted at a model **developer**, **family**, **specific models**, or any mix (match-any). Several artifacts may apply to one model and compose. A published change reaches the targeted agent at the next guidance-resolution boundary with no deploy.

**Essential requirement: the targeted agent actually receives the instructions** (or is told, explicitly, that mandatory text could not be delivered and how to fetch it). Saving to the database is not success.

## 2. Verified baseline (read from `main` at `a00f0542`)

| Capability | Where | State |
| --- | --- | --- |
| Artifact/revision storage, `model-guide` kind, `models`/`modelFamilies`/`modelDevelopers` applicability | `sdk/src/types/guidance.ts` (L43 `modelDevelopers`), `apps/api/prisma/schema/guidance.prisma` | Exists |
| Matching (`modelGuideMatch`: model → family (trailing `*`) → developer, most specific wins), ordering (`sortModelGuides`: developer → family → model → slug), per-slug winner so one artifact appears once | `sdk/src/guidance/resolver.ts` | Exists |
| Catalog identity, `MODEL_UNRESOLVED` warning, `targets[]` for delegation targets, `input.model` for previews | `apps/api/src/modules/guidance/guidance.service.ts` (~L190-300) | Exists |
| `modelGuidance` runtime capability | `guidance.service.ts` `modelGuidanceEnabled` | Exists |
| Execution model guidance in `brief_context` | `modelGuidanceForExecution` (`guidance.service.ts` ~L305), `formatModelGuidance` (`delivery.context-service.ts` ~L672) | Exists, **gaps below** |
| Exposure records | `GuidanceExposure` (`guidance.prisma` L80) | Exists; `brief_context` deliberately does not write it |

## 3. Review findings (gaps to close)

Confirmed by reading the code. Each maps to a phase.

| # | Finding | Evidence | Phase |
| - | ------- | -------- | ----- |
| G1 | **Mandatory text is not delivered.** `formatModelGuidance` emits only `card.summary` + `card.rules` and "Read the full text … if you need it", for every enforcement level. It never reads `item.enforcement`. | `delivery.context-service.ts` L672-692 | 02 |
| G2 | **Failure looks like "no guides".** `modelGuidanceForExecution` wraps everything in `catch { return empty }` and also returns `empty` for unresolved model, disabled capability and tenant error. Callers cannot distinguish. Spec §6.6 forbids this. | `guidance.service.ts` L305-370 | 02 |
| G3 | **Runtime always resolves `channel: 'stable'` and `role: 'worker'`.** Canary can be previewed but a canary-testing operator cannot see an agent receive it; reviewers/orchestrators get worker-role guides. | same function | 02, 06 |
| G4 | **No record of what the agent received.** `brief_context` skips exposure writes, so a later review cannot tell which revision was delivered. | `delivery.brief-snapshot.ts` L146 comment; `GuidanceExposure` | 02 |
| G5 | **Preview has no model input in the Console client** though `guidance.resolve` accepts `model` and `targets`. | spec §Existing implementation | 03, 05 |
| G6 | **Resolve result carries only the single most specific `modelMatch`.** Overlap (one guide matching by developer *and* model) and the other selectors that matched are invisible to admins. | `resolver.ts` `modelGuideMatch` returns first hit | 03 |
| G7 | **Developer match is exact-string.** `Anthropic` vs `anthropic` or a catalog slug change silently matches nothing. Families allow `*`, developers do not (keep: spec only requires exact developer). | `resolver.ts` L103 | 03, 04 |
| G8 | **Resolver result does not include the full body**, only card + `fetchWith`. Preview needs the body of the revision a model would get. | `resolver.ts` item shape | 03 |
| G9 | **Cross-model delegation correctness is untested**: `modelGuidanceForExecution` uses the *execution's* model (correct for the worker) but orchestrator planning must use `targets[]`. No test pins that the orchestrator model is never used for a target. | `guidanceResolve` `targets` loop | 02 |
| G10 | Gateway ≠ developer (OpenRouter etc.) is asserted in the spec but not pinned by a test. | `modelIdentity` | 02 |

### Enhancements added by this review

1. **Delivery status contract** (`delivered | none | unresolved | disabled | failed`) returned by `modelGuidanceForExecution`, surfaced as a one-line notice in `brief_context` when not `delivered`/`none`. Fixes G2 without throwing.
2. **Mandatory inline, bounded.** Mandatory model guides are inlined (full body) up to a budget (`MODEL_GUIDANCE_INLINE_CHARS`, default 6000, per Brief Context, env-configurable in `apps/api` config). Overflow never truncates silently: the overflowing guide is replaced by a `REQUIRED — read before starting: guidance_get("<slug>")` line plus a `MODEL_GUIDANCE_OVERFLOW` warning in the payload. Recommended/optional stay compact (card + fetch line).
3. **Revision pinning in the notice**: each delivered guide is listed `slug@rN`, so an agent report and the exposure ledger agree.
4. **Exposure at delivery**: write one `GuidanceExposure` per delivered revision when `brief_context` is fetched with an `executionId` (idempotent per execution+revision). Fixes G4 without the old "exposure before seen" problem because it happens only when text is actually emitted.
5. **`matchedBy` list** on model-guide items (all selector levels that matched) so the Console can flag overlap (G6). The existing single `modelMatch` stays the delivery order key.
6. **Preview parity guarantee**: Console preview calls the same `guidance.resolve` path as the runtime (`model`, `channel`, `role`, `harnessKey`, `workIntent`); a parity test feeds identical inputs to both and compares slugs/revisions/order.
7. **Console overlap & contradiction aid** (no NLP): for the selected targets show other published model guides that also match, grouped by level, so authors reconcile by reading.
8. **Multi-model preview is bounded** (max 8 models; sequential/parallel with partial failure per model, never all-or-nothing).
9. **Operational canary rule**: agents receive `stable` unless the operator's execution is explicitly launched/resolved with `channel: 'canary'` through `guidance_resolve`. Brief Context stays stable by default (decision D1). Canary testing path is `guidance_resolve({ channel:'canary', model })` and Console preview.

## 4. Decisions

| ID | Decision |
| -- | -------- |
| D1 | Brief Context delivers `stable` only. Canary is observable through preview and explicit `guidance_resolve`. Rationale: canary must not silently change production agent behavior; revisit only with an explicit execution-level channel flag (out of scope). |
| D2 | Delivery role is `worker` for Brief Context executions; `guidance_resolve` callers choose role. Brief Context does not guess other roles. |
| D3 | Mandatory = inline within budget, else explicit required-retrieval line + warning. Never silent truncation. |
| D4 | Match-any across selectors; narrowing by harness/role/work intent unchanged. |
| D5 | Developer keys are lower-case catalog developer ids; Console normalizes on save, API/resolver compares exactly (unchanged). Unknown keys are warnings, not errors. |
| D6 | No schema migration expected. If Phase 02 needs exposure columns/index, one additive migration only. |
| D7 | Community stays unchanged in behavior: `modelGuidance` false → every model guide dropped; authoring refused. Console-specific presentation lives only in the monorepo. |

## 5. Phases

| Phase | Repo | Brief | Done when |
| ----- | ---- | ----- | --------- |
| 01 | both | `01-baseline-and-gap-audit.md` | Gap list G1-G10 confirmed or corrected with evidence; pinned SDK contract compared; no duplicate service proposed |
| 02 | 876-projects | `02-runtime-delivery-assurance.md` | A targeted worker's `brief_context` contains mandatory instructions (or explicit overflow instruction); failures are visible; exposure recorded |
| 03 | 876-projects | `03-resolve-contract-for-preview.md` | `guidance_resolve` returns `matchedBy`, revision body access for preview, and per-target identity; contract exported from SDK |
| 04 | 876 | `04-console-model-targeting.md` | Editor saves developer/family/model targets from the catalog, list shows/filters targets |
| 05 | 876 | `05-console-model-preview.md` | Preview with one or many models, canary/stable, matches runtime |
| 06 | both | `06-publication-refresh-e2e.md` | Draft → canary → stable → rollback → retire observed end to end at refresh boundaries |
| 07 | both | `07-tests-and-docs.md` | Acceptance matrix §6 satisfied; docs written |

Order: 01 → (02, 03 in parallel; both touch `guidance.service.ts` so sequence if they conflict) → 04 → 05 (needs 03) → 06 → 07.

SDK sync: the 876 monorepo pins SDK at `e4a1e112`. Phase 01 diffs `sdk/src/types/guidance.ts`, `sdk/src/guidance/*` between pin and `main`. Phase 03 changes the SDK contract, so the monorepo pin **must** then be advanced in Phase 04 (the plan's earlier claim "only if a contract changed" is now true by design).

## 6. Acceptance matrix → owning test

| # | Requirement | Test location |
| - | ----------- | ------------- |
| 1-2 | Google-wide guide matches Google, not Anthropic | `sdk/src/guidance/resolver.test.ts` |
| 3-4 | Family (incl. `*`) and exact model | same |
| 5-6 | Multi-key and developer+model match-any | same |
| 7-8 | Order developer→family→model; one appearance | same (`sortModelGuides`, multi-selector artifact) |
| 9 | Unpublished/retired/irrelevant excluded | resolver + `guidance.model-guidance.test.ts` |
| 10 | Unknown model → `MODEL_UNRESOLVED`, no invented attribution | `guidance.model-guidance.test.ts` |
| 11-12 | Catalog-backed selectors; selections persist across revisions | monorepo Console feature tests |
| 13 | Preview equals runtime | parity test (Phase 03/05) |
| 14 | Canary vs stable revisions | resolver + Console preview test |
| 15 | Denied operator cannot create/draft/publish | `guidance.permissions.test.ts` + Console action tests |
| 16 | Non-model guidance editing unchanged | Console regression test |
| 17-18 | Gemini worker gets Gemini guide; Claude worker gets Anthropic guide with non-Claude orchestrator | delivery DB test (`pnpm test:api:delivery-db`) |
| 19 | Delegation-target preview uses target model | `guidance.model-guidance.test.ts` (`targets[]`) |
| 20 | Mandatory delivered or unavailability reported | delivery test (inline, overflow, failure status) |
| 21-22 | Publish visible at next boundary; rollback restores | integration test (Phase 06) |
| 23 | Failure ≠ unauthorized access or silent misclass | service test (status `failed`, no guides leaked) |
| 24 | Community refuses authoring and delivers none | `guidance.permissions.test.ts` / capability test with `modelGuidance=false` |

## 7. Risks

| Risk | Mitigation |
| ---- | ---------- |
| Token growth from inlined mandatory text | Budget (D3), mandatory-only inlining, recommended stays compact |
| Contradictory overlapping guides | Overlap view (enhancement 7); ordering does not resolve contradictions and the docs say so |
| Two repos drift | SDK pin advanced in Phase 04; phase reports record both SHAs |
| Host memory (see shared rules) | No full-repo `tsc`; targeted vitest only |
| Guidance authority overclaimed | Docs state practical authority depends on how the harness includes the text |

## 8. Out of scope

Execution Reviews/Corrections, Fix Briefs/Reports, model analytics, auto-generated guidance, benchmarking, rerouting, new preference systems, two-way repo instruction sync, mid-turn injection, model-written rewrites, replacing Server Guidance, separate storage.

## 9. Definition of done

An operator can: open Server Guidance; create a model guide; target a developer, family, one or several models; write Markdown; save a draft; preview exactly which models/contexts match; publish canary then stable; start or delegate work to an applicable model and see the instructions delivered; edit remotely with no deploy; roll back or retire; audit published revisions and, via exposures, which revision an execution received.
