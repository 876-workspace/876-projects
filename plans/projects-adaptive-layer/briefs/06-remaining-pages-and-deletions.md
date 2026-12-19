# Move the remaining Projects pages and delete the old components

Issue: PROJ-983 · Plan: Adaptive layer in 876 Projects, Phase 6 · Worker: Duet

## Objective

Every Projects page is on the adaptive layer, the old components are gone and a lint rule keeps the design system's import boundary.

## Scope

1. Remaining lists and records, by group: settings (16 files), reports and dashboards, customers, delivery, runs and the AI catalog, time, docs, custom modules (`m/`, `x/`), finance, intake and forms, fleet and agents, design.
2. Remove the three `useIsMobile` callers and `useIsMobile` itself; remove `FloatingActions`, `ResourceToolbar`, `ListDetailShell` where replaced, and any shell leftovers (D07).
3. ESLint rule: `src/design-system/**` imports nothing from `src/app/**`, `src/features/**` or `src/lib/**` other than `src/lib/utils` and `src/components/ui/**`.
4. Update `plans/my-work-and-inbox` Briefs 01 and 04 to 09 to name the adaptive components they now build on, and Decision D16 there to the order in D02 of this plan. Do not change anything else in that plan.

## Requirements

- `rg -n "useIsMobile|ResourceToolbar|FloatingActions|PhoneTitleBar" src` returns nothing outside tests that assert their absence; paste the output.
- Console `pages.spec.ts` equivalent for Projects in `tests/ui/projects/adaptive/` covers one page per group in the gallery or against fixture data.
- Stop after a complete group if the session runs out; interrupted report lists the rest.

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

PWA work (Phase 7). Visual token changes.

## Deliverables

- The PR described in Constraints.
- `plans/projects-adaptive-layer/reports/06-remaining-pages-and-deletions.md`, with Summary, Changes, Changed files, Verification (table), Deviations, Known limitations and Follow-up actions. If the phase stops partway, write an interrupted report listing what remains by route.
