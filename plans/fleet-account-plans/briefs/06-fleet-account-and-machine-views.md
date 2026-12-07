# Show plan, machines and installed tools in the Fleet views

Issue: PROJ-699, PROJ-704 · Plan: Fleet account plans, machines and installed tools, Phase 6 · Worker: Gemini Neon high

## Objective

The Fleet pages show each account's catalogue plan (logo, name, price), the machines it is signed in on, and each machine's installed tools.

Where you work: main checkout `/root/projects/876-projects`, branch `fix/ai-catalogue-current-data`. The tree is shared with other workers: never run `git checkout/switch/stash/reset/clean/commit`, and change only the files this Brief names (plus their tests). Read `plans/fleet-account-plans/plan.md` and its decisions first. Only `src/features/fleet/**`, `src/app/(app)/fleet/**` and their tests.

## Current code

- `src/features/fleet/account-card.tsx:133` shows `account.planLabel` as text. `usage-page.tsx`, `fleet-board-pages` tests.
- Phase 2 adds `account.plan`; Phase 3 makes `machines` accurate; Phase 4 adds `machine.facts.installedTools`.

## Target

- Account card: provider logo (`AiBrandIcon` with the plan's provider), plan name linking to `/runs/ai-catalog/plans` (the plan), monthly price (`$20/mo`), and a small row of machine name chips. No plan: show `planLabel` in muted text, or "Plan unknown".
- Plan buckets explain the quota bars: under the weekly bar show the plan's bucket note shortened to one line.
- Machine card/section: "Tools" row of harness icons (`HarnessMark`) with version in the tooltip.
- Phone width 390 px: one column, no truncated plan name.

## Tests

Update `fleet-page.test.tsx` / `fleet-board-pages.test.tsx` fixtures (replace `planLabel: 'Max 20x'` with a `plan` object for Claude Ultra) and assert plan name, price, machine chips and tools render.

## Done when

`pnpm vitest run src/features/fleet` passes; report includes a 390 px screenshot if the dev server runs, else the markup.
