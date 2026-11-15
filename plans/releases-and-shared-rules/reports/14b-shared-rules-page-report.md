# 14b — Shared rules page and Project settings section report

## 1. Result

Done (with Phase 15 adapters cleanly bounded). Implemented the organization-level **Shared rules** page at `/settings/shared-rules`, added the **Shared rules** link beside **Agents & planning** under Organization settings navigation, added the **Rules and skills** section (with source attribution, token estimates, large-rule warnings, per-repository totals, and mirrored promotion) to `/projects/[projectId]/settings`, implemented the four Next.js API route adapters under `src/app/api/guidance/`, wired `guidance` and `guidanceAdmin` onto the server Projects client, and added component, route, diff, and navigation tests.

## 2. Changes

- `src/lib/clients/projects.ts` — exposed `guidance` (service client) and `guidanceAdmin` (operator client via `createProjectsOperatorClient`).
- `src/app/api/_lib/error-status.ts` — mapped `projects/guidance-*` error codes to HTTP statuses (403, 404, 409, 422).
- `src/app/api/guidance/_lib.ts` — shared authorization (`settings.edit`) and guidance SDK response adapter for `[guidanceId]` route handlers.
- `src/app/api/guidance/route.ts` — `GET /api/guidance` route handler listing organization guidance via `projects.guidanceAdmin.list`.
- `src/app/api/guidance/[guidanceId]/applicability/route.ts` — `PATCH /api/guidance/[guidanceId]/applicability` adapter delegating to `assignProjects`, `assignRepositories`, or `patchApplicability`.
- `src/app/api/guidance/[guidanceId]/promote/route.ts` — `POST /api/guidance/[guidanceId]/promote` adapter delegating to `projects.guidance.promote`.
- `src/app/api/guidance/[guidanceId]/propose-upstream/route.ts` — `POST /api/guidance/[guidanceId]/propose-upstream` adapter calling Phase 15 `proposeUpstream` when present or returning 501 `projects/not-implemented` until Phase 15 lands.
- `src/features/guidance/types.ts` — UI and loader types for Shared rules and Project rules.
- `src/features/guidance/line-diff.ts` — zero-dependency LCS line diff utility (`computeLineDiff`) for the rule diff modal.
- `src/features/guidance/shared-rules-utils.ts` — formatting and aggregation helpers (`formatAppliesTo`, `formatGuidanceKind`, `formatProjectRuleSource`, `formatTokenEstimate`, `summarizeRepositoryStatuses`, `pickDisplayRevision`, `resolveRevisionStats`, `computeRepositoryTotals`).
- `src/features/guidance/load-guidance-data.ts` — server data loaders `loadOrganizationSharedRules` and `loadProjectRules` reading `guidance.ruleSizeWarning`, artifact details, Projects, repositories, and teams.
- `src/features/guidance/components/applies-to-picker.tsx` — modal Project & repository picker saving via `PATCH /api/guidance/[guidanceId]/applicability`.
- `src/features/guidance/components/rule-diff-modal.tsx` — `{slug} in {repository}` diff dialog with `"Keep 876 version (sync)"` (`eight76 guidance sync`) and `"Propose this edit"` (`POST /api/guidance/[guidanceId]/propose-upstream`).
- `src/features/guidance/components/shared-rules-table.tsx` — Organization Shared rules client table and promotable Mirrored files table.
- `src/features/guidance/components/shared-rules-data.tsx` — async server wrapper feeding `SharedRulesTable` inside `<Suspense>`.
- `src/features/guidance/components/project-rules-section.tsx` — Project settings **Rules and skills** client tables (rules + per-repository token totals + promote button on mirrored items).
- `src/features/guidance/components/project-rules-data.tsx` — async server wrapper feeding `ProjectRulesSection` inside `<Suspense>`.
- `src/app/(app)/settings/shared-rules/page.tsx` — `/settings/shared-rules` page authorized with `settings.view` and exact `ui-copy.md` title/intro.
- `src/app/(app)/settings/_lib/settings-nav.ts` — added `Shared rules` (`/settings/shared-rules`) under Organization beside `Agents & planning`.
- `src/app/(app)/projects/[projectId]/settings/page.tsx` — added `<section>` for `"Rules and skills"` rendered inside `<Suspense>`.
- `src/app/api/guidance/route.test.ts` — unit tests for all four `/api/guidance` route handlers.
- `src/features/guidance/line-diff.test.ts` — unit tests for `computeLineDiff`, `formatAppliesTo`, `summarizeRepositoryStatuses`, and `computeRepositoryTotals`.
- `src/features/guidance/components/shared-rules-table.test.tsx` — component tests for empty state, assigned Projects, size warning, `"Not checked"`, Applies-to picker, diff modal + sync command + propose-upstream, and mirrored promotion.
- `src/features/guidance/components/project-rules-section.test.tsx` — component tests for empty state, rule sources, token estimates, large-rule warnings, per-repository totals, and mirrored promotion.
- `src/app/(app)/settings/shared-rules/page.test.tsx` — page test verifying header copy and `settings.view` authorization.
- `src/app/(app)/projects/[projectId]/settings/page.test.tsx` — updated page test to verify `"Rules and skills"` heading and mock `ProjectRulesData`.
- `src/app/(app)/settings/_lib/settings-nav.test.ts` — updated available settings href list to include `/settings/shared-rules`.

## 3. Checks

- `pnpm lint src/lib/clients/projects.ts src/app/api/_lib/error-status.ts src/app/api/guidance src/features/guidance 'src/app/(app)/settings/shared-rules' 'src/app/(app)/settings/_lib/settings-nav.ts' 'src/app/(app)/settings/_lib/settings-nav.test.ts' 'src/app/(app)/projects/[projectId]/settings/page.tsx' 'src/app/(app)/projects/[projectId]/settings/page.test.tsx'` → exit code 0 (0 errors, 0 warnings) → **observed**.
- `pnpm exec vitest run --config vitest.config.ts src/app/api/guidance/route.test.ts src/features/guidance/line-diff.test.ts src/features/guidance/components/shared-rules-table.test.tsx src/features/guidance/components/project-rules-section.test.tsx 'src/app/(app)/settings/shared-rules/page.test.tsx' 'src/app/(app)/projects/[projectId]/settings/page.test.tsx' 'src/app/(app)/settings/_lib/settings-nav.test.ts' 'src/app/(app)/settings/_lib/settings-nav-binding.test.ts'` → 8/8 test files passed, 27/27 tests passed → **observed**.
- Whole-repo TypeScript check (`tsc`) and full-suite test run (`pnpm test`) → **not-run** (skipped per `00-shared-rules.md` OOM constraint on web app / api / sdk).

## 4. Deviations

- Because Phase 15 (standards-check Verification and `proposeUpstream`) does not exist on this branch yet:
  - `loadOrganizationSharedRules` initializes `repositoryStatuses: []`, so **Repositories in sync** renders `"Not checked"` until Phase 15 verification records are wired. When `repositoryStatuses` contains `edited` or `behind` items (exercised in component tests), the cell opens `RuleDiffModal`.
  - `POST /api/guidance/[guidanceId]/propose-upstream` calls `projects.guidance.proposeUpstream` when present at runtime and returns HTTP `501` (`projects/not-implemented`) until Phase 15 adds that SDK method.
- Added `"Actions"` button column / `"Promote to shared rule"` on both the Organization Mirrored files table and Project settings **Rules and skills** table so mirrored items can be promoted from either surface.

## 5. TODO(guidance)

- `src/app/api/guidance/[guidanceId]/propose-upstream/route.ts`: `TODO(guidance): remove fallback once Phase 15 adds guidance.proposeUpstream to @876/projects.`
- `src/features/guidance/components/shared-rules-table.tsx`:
  - `TODO(guidance): confirm empty state copy in ui-copy.md.` (currently `"No shared rules yet"` / `"Shared rules and skills created for your organization will appear here."`)
  - `TODO(guidance): confirm mirrored section title and columns in ui-copy.md.` (currently `"Mirrored files"`)
- `src/features/guidance/components/project-rules-section.tsx`:
  - `TODO(guidance): confirm empty state copy in ui-copy.md.` (currently `"No rules or skills apply yet"` / `"Organization shared rules, team rules, and mirrored files for this Project will appear here."`)

## 6. Findings

- `ProjectsTableCard` titles/headers and Project settings error notices are rendered as clean Projects design-system surfaces; no out-of-scope regressions observed in the touched test runs (`settings-nav`, `settings-nav-binding`, and `projects/[projectId]/settings/page.test.tsx` all pass). Note that `projects/[projectId]/settings/page.test.tsx` continues to emit an existing React stderr warning for `<ProjectPreferencesSection>` being an async server helper tested in client render.
