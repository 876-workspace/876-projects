# Port the PWA prompts and field performance data into Projects

Issue: PROJ-984 · Plan: Adaptive layer in 876 Projects, Phase 7 · Worker: Duet

## Objective

Projects uses Console's install hint, update prompt, offline banner, chunk-reload recovery and Web Vitals reporting, replacing its own versions.

## Current code

- `src/components/ui/components/service-worker-registration.tsx`, `src/components/ui/announcements/use-app-update.ts`, `src/app/(app)/install/`, `public/pwa/`.

## Scope

1. Console `adaptive/pwa/` → `src/design-system/adaptive/pwa/`.
2. Replace Projects' update prompt with `update-prompt.tsx`, keeping Projects' service worker and its registration. Remove `use-app-update.ts` if nothing else needs it.
3. Install hint and install-prompt capture alongside the existing install guide page; the guide page stays.
4. Web Vitals beacon: send to a Projects route that records into the existing telemetry or statistics layer if one fits; if none exists, log on the server and file an Issue for storage instead of adding a table. Say which in the report.
5. Console `pwa.spec.ts` → `tests/ui/projects/adaptive/`.

## Requirements

- Works with Phase 3's shell; it may run in parallel with Phases 4 to 6 because it touches different files. If a file conflicts, rebase onto the latest phase branch.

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

Push notifications (My Work plan Phase 9).

## Deliverables

- The PR described in Constraints.
- `plans/projects-adaptive-layer/reports/07-pwa-and-performance.md`, with Summary, Changes, Changed files, Verification (table), Deviations, Known limitations and Follow-up actions. If the phase stops partway, write an interrupted report listing what remains by route.
