---
brief: 13c-console-model-guides
status: complete
result: Console can create guidance artifacts and edit model-guide targeting fields; all brief tests pass.
worker:
  harness: agy
  account: agy3
  model: claude-sonnet-5-5
  effort: medium
started: 2026-11-09T20:43:52Z
ended: 2026-11-09T20:46:00Z
attempt: 2
---

# Phase 13c report: Console: create guidance and edit model guides

## Outcome

Complete. I reviewed every step of the brief against the previous worker's uncommitted diff and found all of it present and correct, so I made no code changes. The wrapper has `create` and the `GuidanceArtifactInput` type. The model has the three targeting fields, `GUIDANCE_KINDS` and `buildArtifactInput`. `createGuidanceAction`, the new page and form, the list-page link, the editor's model-guide fields and the `kind` prop are all in place. Both test commands pass.

## Changes

| Path | Change |
| ---- | ------ |
| packages/projects-hosted/src/guidance-admin.ts (+test) | `create` and `GuidanceArtifactInput` |
| apps/console/src/features/apps/guidance/guidance-model.ts (+test) | model target fields, `GUIDANCE_KINDS`, `buildArtifactInput`, `buildRevisionInput` mapping |
| apps/console/src/app/(app)/apps/[slug]/guidance/_actions.ts (+test) | `createGuidanceAction` |
| .../guidance/_components/guidance-editor.tsx | three model fields shown only for `model-guide`, `kind` prop |
| .../guidance/_components/new-guidance-form.tsx | new |
| .../guidance/new/page.tsx | new |
| .../guidance/page.tsx | `New guidance` link |
| .../guidance/[...guidanceSlug]/page.tsx | passes `kind` |
| .../guidance/_components/guidance-ui.test.tsx | editor tests |

## Contracts added or changed

`createGuidanceAdminClient(...).create(input)`, `GuidanceArtifactInput`, `GUIDANCE_KINDS`, `buildArtifactInput`, `createGuidanceAction({ appSlug, fields })`, and the `modelDevelopers`, `modelFamilies` and `models` fields on `GuidanceApplicability` and `RevisionDraftFields`.

## Decisions taken and deviations

- The editor's `kind` prop is optional (`kind?: string`).
- `buildRevisionInput` reads the new fields with `?? ''`. I left both as they were.
- Console messages and labels match the brief exactly.

## Verification

| Command | Result | Observed / not run / could not run here |
| ------- | ------ | --------------------------------------- |
| `pnpm --filter @876/projects-hosted test` | 147 files, 1446 tests passed | observed |
| `pnpm --filter @876/console-app exec vitest run "src/app/(app)/apps/[slug]/guidance" src/features/apps/guidance` | 3 files, 36 tests passed | observed |
| tsc / next build | skipped per host limits | not run |

Types not checked on this host.

## Out-of-scope edits

None by me. `docs/delivery/planning-folder-standard.md` is untracked in the working tree and is not part of this brief. I did not touch it.

## Not done

None.

## Notes for the orchestrator

I did not run prettier or eslint on the changed files, to be fast. Run them before commit if wanted.

## Orchestrator review (attempt 2)

Verdict: accepted
### Findings
F01 — first worker (agy2 Gemini) was stopped midway because the user needed the monorepo main tree · minor · environment. Correction C01 — agy3 / claude-sonnet-5-5 / medium finished the brief against the existing diff · done, verified.
Checks: `vitest run src/guidance-admin.test.ts` (projects-hosted) — 6 passed — observed; `vitest run guidance + features/apps/guidance` (console-app) — 3 files, 36 passed — observed; prettier on changed files — run by the orchestrator; Console types and `next build` — not run (host limit). Monorepo commit pushed on `feat/projects-model-guidance`, main tree switched back to `main`.
