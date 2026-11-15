# Phase 08: release views

**Worker:** agy Claude Sonnet (UI). **Branch:** `feature/releases-and-shared-rules` after 06b. Read `00-shared-rules.md`
first and `.agents/rules/frontend/index.md` (read only its matching rows). Copy: `guidance/ui-copy.md` exactly.

## Read first

`src/features/projects/releases/releases-view.tsx`, `release-detail-view.tsx`, `src/app/(app)/projects/[projectId]/releases/**`,
`src/app/api/projects/[projectId]/releases/**`, the SDK release resources after 06b, an existing table page in
`src/features/projects/` for patterns.

## Build

1. **Project → Releases** (rewrite `releases-view.tsx`): unit switcher when the Project has more than one unit; table
   columns from the copy file; "Not released yet" section from `status`; "Prepare release" dialog calling prepare
   (shown only with `releases.manage`; the server enforces it).
2. **Release detail** (rewrite `release-detail-view.tsx`): sections Changes, Notes (tabs; read-only render of
   `notes` JSON; approve buttons are added in Phase 10), Contents (bill of materials table with source badge
   workspace/registry), Deployments (environment, edition, status, provider link, time), Activity. Keep the existing
   pull-request list (it now comes from the change entries' PR URLs plus the Issues' links).
3. **Unit page** `src/app/(app)/projects/[projectId]/releases/units/[unitId]/page.tsx`: header, "Used by" and "Uses" tables
   from the derived consumers/dependencies, latest releases.
4. **Organization → What's deployed** page under the organization area (find where organization-level pages live; add a
   nav entry beside the closest existing organization report): table from `GET /deployments/current`.
5. Next.js API route handlers under `src/app/api/projects/[projectId]/release-units/**` following the existing release
   handlers (adapters only).

Before writing routing or page code read the matching guide in `node_modules/next/dist/docs/` (AGENTS.md).

## Checks

Component tests in the existing style for each view (empty, one unit, several units, behind consumer); `pnpm lint` on
changed files. Web `tsc` is not run on this host: say so.
