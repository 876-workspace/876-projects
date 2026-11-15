# Phase 14b: Shared rules page

**Worker:** agy Claude Sonnet. **Branch:** after 14a. Read `00-shared-rules.md` first and the frontend rule index rows
that match. Copy: `guidance/ui-copy.md` § "Organization → Shared rules".

## Build

1. Organization page "Shared rules": find where organization guidance or settings pages live (search `guidance` under
   `src/app/(app)` and `src/features`); add the page beside them. Table columns from the copy file; "Applies to" opens a
   picker of Projects and repositories that calls the 14a helpers; repository status column reads the latest
   standards-check Verification per repository (Phase 15; until then show "Not checked").
2. Project settings: a "Rules and skills" section listing what applies to this Project with where it comes from
   (organization shared, team, project, mirrored archive) and a "Promote to shared rule" action on mirrored items.
3. Route handlers under `src/app/api/` as adapters to the SDK.

## Checks

Component tests (empty, assigned to some Projects, mirrored item with promote); `pnpm lint` on changed files.

## Additions from the feature review (D19)

- "Size" column (`~{n} tokens`, "Large" warning) and a per-repository total in Project settings (I30).
- Diff modal on `edited`/`behind` repository status with "Keep 876 version (sync)" (shows the command) and "Propose this
  edit" (calls the propose-upstream route from 15) (I28). Use `diff` (jsdiff, BSD-3-Clause) if it is already a
  dependency; otherwise a simple line diff component.
