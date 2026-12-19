# Port overlays, actions, page header and form helpers into Projects

Issue: PROJ-979 · Plan: Adaptive layer in 876 Projects, Phase 2 · Worker: Duet

## Objective

Projects has Console's intent-based overlays, action descriptors with the command registry, the page header and the form helpers, all shown in the gallery. Pages do not use them yet.

## Scope

- Console `design-system/adaptive/overlay/` (including `presentations/`) → `src/design-system/adaptive/overlay/` (Console D04, D11).
- Console `adaptive/actions/` → `src/design-system/adaptive/actions/` (Console D05). `common-actions.ts` and tests import Console's `users-actions`, `orgs-actions` and `apps-actions`: replace those with Projects equivalents in `src/design-system/adaptive/actions/projects-common-actions.ts` (create issue, create goal, open search) and record it in `SOURCE.md`.
- Console `adaptive/page-header/` and `adaptive/form/` → the same paths in Projects.
- Gallery sections and Console specs `overlays.spec.ts` and `actions.spec.ts` → `tests/ui/projects/adaptive/`.

## Requirements

1. Back closes the top overlay first in Chromium and WebKit (Console D11), proven in the overlays spec.
2. Dialogs with inputs sit above the phone keyboard (`use-keyboard-inset`).
3. `PageAction` descriptors are serializable; handlers are registered with `useActionCommands`.
4. Existing Projects `design-system/overlays/*` primitives stay; the adaptive overlay builds on them as Console's does. Where Projects' primitive differs from Console's in a way the overlay needs, bring Projects' primitive in line and record it.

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

Moving any page or the shell onto these components.

## Deliverables

- The PR described in Constraints.
- `plans/projects-adaptive-layer/reports/02-overlays-actions-and-page-header.md`, with Summary, Changes, Changed files, Verification (table), Deviations, Known limitations and Follow-up actions. If the phase stops partway, write an interrupted report listing what remains by route.
