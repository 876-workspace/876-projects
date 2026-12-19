# Move the Projects work lists onto adaptive resource lists

Issue: PROJ-981 · Plan: Adaptive layer in 876 Projects, Phase 4 · Worker: Duet

## Objective

Console's `ResourceList` exists in Projects and the core work lists use it, with `PageHeader` and phone rows that load on scroll (Console D12).

## Scope

1. Console `adaptive/resource-list/` → `src/design-system/adaptive/resource-list/`. It replaces `src/design-system/data/use-phone-list-pages.ts` (D05); delete the old hook when its callers move.
2. Move these routes, following the per-page playbook in `plan.md`, in this order: issues (`src/app/(app)/issues`, `src/features/projects/components` list files), projects, goals, initiatives, cycles, triage, my work, inbox, notifications, labels, teams, activity, calendar, task lists.
3. Gallery list section and Console `lists.spec.ts` → `tests/ui/projects/adaptive/`.

## Requirements

- Saved views, filters, sorting, grouping and paging keep working; their existing tests pass unchanged or are updated with the reason in the report.
- Each resource has a phone row definition: title on up to two lines, muted meta line, no repeated project key.
- If the session cannot finish every route, stop after a complete route and write an interrupted report listing the rest.

## Constraints

- Branch from the previous phase branch (Phase 1 from `feat/projects-adaptive-layer`) as `feat/projects-adaptive-layer-<n>-<slug>`; open one PR into the previous phase branch. Do the work yourself; never delegate to Claude Code or another agent. Work straight through without stopping for updates.
- Read `plan.md`, every file in `decisions/`, and the Console Decisions and matching Console Brief in `reference/console-plan/` first. This plan's Decisions win over the Console ones; say so in the report when they disagree.
- The Console source is 876-workspace/876 at `e846551a3`. If you cannot read that repository, the file contents you need are described in `reference/console-plan/`; report any file you could not obtain instead of inventing it.
- Copied files keep Console's names, exports and props. Every intended difference goes in `src/design-system/adaptive/SOURCE.md` (D03).
- Keep the Projects look: no token value changes (D04).
- pnpm only. No compatibility aliases, re-exports, deprecated routes or version fields. Delete what you replace (D07).
- Conventional commits. No AI attribution trailers.

## Verification

Run and paste real output in the report:

- the Vitest files you added or changed: `pnpm exec vitest run --config vitest.config.ts <files>`
- `NODE_OPTIONS=--max-old-space-size=4096 npx tsc --noEmit -p tsconfig.json`
- `pnpm exec eslint <changed files>`
- the gallery browser specs for the parts this phase touched
- 390×844 and 1440×900 screenshots, light and dark, of every changed page or gallery section, attached to the PR

## Out of scope

Settings, reports, dashboards, customers, delivery and runs lists (Phase 6). Record pages (Phase 5).

## Deliverables

- The PR described in Constraints.
- `plans/projects-adaptive-layer/reports/04-resource-lists-and-work-lists.md`, with Summary, Changes, Changed files, Verification (table), Deviations, Known limitations and Follow-up actions. If the phase stops partway, write an interrupted report listing what remains by route.
