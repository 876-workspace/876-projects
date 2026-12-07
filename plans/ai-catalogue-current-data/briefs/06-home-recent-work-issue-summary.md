# Show the Issue summary in Recently completed and tighten summary writing

Issue: PROJ-700 · Plan: Current AI catalogue data, Phase 6 · Worker: Gemini Neon high

Owner, 2026-12-07 (approved): the home page "Recently completed" list shows the run report's summary under each Issue. It should show the Issue's own `summary`. Issue summaries should be short and say what the work fixes or adds.

## Where you work

Main checkout `/root/projects/876-projects`, branch `fix/ai-catalogue-current-data`. Tree is shared: never `git checkout/switch/stash/reset/clean/commit`. Other workers edit `sdk/src/ai-catalog/**`; do not touch them.

## Current code

- `apps/api/src/modules/home-dashboard/home-dashboard.recent-work.ts:262-270` builds each item; `summary: own?.summary ?? ''` is the report summary.
- `src/features/home/home-dashboard.tsx:453` renders `work.summary` under `issueIdentifier · title`.
- Issue `summary` is `z.string().max(280)` (`apps/api/src/modules/issues/issues.schemas.ts:92`).
- Writing guidance seed: `sdk/src/guidance/seed.ts` (slug `projects/writing`).

## Target

1. Load the Issue's `summary` with the Issue used for `issueIdentifier` (assigned Issue, else run Issue) and return it as `issueSummary: string | null` on the recent-work item (API type, SDK type in `sdk/src/types.ts`, serializer). Remove the report `summary` field from the item if nothing else reads it (grep first); no fallback to the report text.
2. The home card shows `issueSummary`, one line (`line-clamp-1`), hidden when null.
3. Guidance in `sdk/src/guidance/seed.ts` `projects/writing`: an Issue summary is one sentence, at most ~140 characters, plain words, says what is wrong or what is added (bug: "X does Y instead of Z"; feature: "Adds X so Y"). No dates, keys, file paths, model names or evidence; those go in the description. Add two right/wrong examples.
4. Tests: recent-work test asserting `issueSummary` comes from the Issue, not the report; home dashboard render test for the summary line.

## Done when

`pnpm vitest run apps/api/src/modules/home-dashboard src/features/home sdk/src/guidance` passes. Report lists changed files.
