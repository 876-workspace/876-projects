---
id: D15
status: accepted
date: 2026-11-09
decided-by: user
---

# D15: Model-specific guidance is a Cloud feature

## Status

Accepted (user, 2026-11-09).

## Context

The user: "The specific settings feature I want to introduce to Cloud right now is adding additional guidance to specific AI models. Because Gemini models really need to be prompted differently. This feature would not go to Projects Community." D04 had made model guidance a shared mechanism. Hosted features in this codebase are server capabilities resolved by the `runtimeFeatures` provider (agent-delegation D14; `transcriptUpload` works this way). The hosted composition landed on monorepo `main` with #941 and #944, but its providers entry does not yet supply `runtimeFeatures`.

## Decision

- Add `modelGuidance: boolean` to `RuntimeCapabilities`. Community's `runtimeFeaturesLocal` returns `false`. Cloud's providers entry returns `true` (Phase 13a).
- **Naming** (user, 2026-11-09: "should we call them guidance or are we creating a standard name"): **Guidance** stays the umbrella term for every server instruction artifact. A guidance item aimed at models is a **model guide** (kind `model-guide`), parallel to the existing **harness guide** (`harness-guide`). The feature is **Model guidance**.
- **Levels**: a model guide targets one or more of three levels, from broad to specific:
  - **developer**: `modelDevelopers`, the AI catalog developer organization key, for example `anthropic` or `google`;
  - **family**: `modelFamilies`, the catalog family; an entry ending in `*` matches by prefix, so `gemini-*` means every Gemini family;
  - **model**: `models`, canonical catalog keys.

  Any number of model guides can apply to one model at once. The server loads published guidance once per request and matches in memory. Matching guides come back ordered developer → family → model (then by slug), each tagged with `modelMatch: 'developer' | 'family' | 'model'`.

- Add guidance kind `model-guide`, whose applicability requires at least one of `modelDevelopers`, `modelFamilies` or `models`. With the capability off, the guidance admin API refuses to create or revise a `model-guide` (`projects/capability-unavailable`), and the resolver drops `model-guide` entries before matching.
- Matching is server-side for the caller, for delegation targets, and in `brief_context` (plan §7.2).
- Console → Server Guidance gains the kind and the fields (Phase 13b). 876's own model guides are system-scope artifacts in the Cloud database.
- Harness guidance (`harness-guide`, including the Codex goal block) stays shared.

## Rationale

The user decided the edition. The capability pattern keeps one public client and one resolver, and leaves the commercial boundary on the server, where it is enforced.

## Alternatives considered

- Private `guidanceSources` implementation in the monorepo: rejected for now. It needs a new seam (sources receive no model context today) and a second store, and the hosted composition only just landed.
- Shared mechanism with Cloud-only content: rejected by the user's instruction.

## Consequences

Community self-hosters cannot create model guidance. Size limits per model family (`delegation.briefSizeLimits`) remain shared typed values. The edition feature map (D18) lists `model-guidance` as cloud-only with gate `capability: modelGuidance`.
