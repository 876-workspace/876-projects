# Phase 14: Edition feature map in code

Size: S (child brief 14a). Wave 1. Depends on Phase 00 (doc written) and 02a (`modelGuidance` capability exists).

## Goal

The SDK exports one typed list of edition-relevant features (shared, Community-only, Cloud-only, with their gates). Tests fail when the list, the architecture doc and the Community runtime capabilities disagree. Agents and code read one source (D18).

## Context

- `docs/architecture/editions-feature-map.md` (written in Phase 00): rules plus a Markdown table with columns `Key | Availability | Gate | Owner | Summary` and 23 rows.
- `sdk/src/delivery-capabilities.ts`: `runtimeCapabilitiesSchema` (after 02a: `transcriptUpload, remoteContinue, cloudRunners, traceRetentionDays, modelGuidance`).
- `apps/api/src/providers/runtime-features/local.ts`: `runtimeFeaturesLocal`.
- `sdk/src/product/` holds `modules.ts`, `navigation.ts` and `permissions.ts`. Product facts live here.

## Decisions that apply

- D18: "A typed map `EDITION_FEATURES` in `sdk/src/product/editions.ts` … `docs/architecture/editions-feature-map.md` is the human and agent view. A test asserts that its table equals the typed map. Tests assert that capability gates name real `RuntimeCapabilities` fields and that Community's local providers report every cloud-only capability as off."

## Child briefs

| Brief | What                                                      | Worker |
| ----- | --------------------------------------------------------- | ------ |
| 14a   | `editions.ts`, the doc-equality test, the capability test | Gemini |

## Not in this phase

A module-catalog check for cloud-only modules: `time-tracking`, `project-finance` and `client-portal` still exist in Community until editions Phase 12 removes them. Add that check when they are removed (note it in the report).
