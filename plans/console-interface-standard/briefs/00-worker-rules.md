# Shared rules for every phase

Read this file, your Brief and the Decisions it names before you start. Do all of the work yourself. Never start another agent.

## Repositories

- Work in the worktree you were given, a checkout of `876-workspace/876-projects` on your phase branch.
- Console source is 876-workspace/876 at commit `d270cc5ed4d30469d9dea78b48726002ac75127b` (D02). Read it with `git -C /root/projects/876 show d270cc5ed:<path>`. Never change that repository, and never copy from its working tree, which holds other people's edits.
- Paths that start with `src/`, `sdk/`, `apps/api/` or `tests/` are in 876-projects. "Console" before a path means `apps/console/src/` in 876. "Shared UI" means `packages/ui/src/` in 876.

## Before you write code

1. Run `git fetch origin` and check that your branch holds the latest `feature/console-interface-standard`.
2. Do your Brief's "Check first" steps. Find code by name; lines move.
3. If a check no longer holds, keep the requirement, change the steps, and write it under Deviations in the report.

## Code

- pnpm only. Add no dependency unless the Brief names it.
- Replace and delete. No aliases, re-exports, adapters or version fields.
- Use Projects' tokens and design-system components. No raw colour values outside `theme/`.
- `src/design-system/adaptive/SOURCE.md` lists each copied file and each intended difference.
- UI text is plain, short and in sentence case.
- Never weaken a permission check. The API enforces access; hiding a button is not a check.
- Never run a migration or a script against a live database, deploy, or commit. The orchestrator does those.

## Tests

- Follow `.agents` or `AGENTS.md` testing rules: add a test only when it would catch a realistic mistake. Do not test copied markup or class names.
- Run the tests beside the files you changed, then `npx tsc --noEmit` for the packages you touched, on powerhouse or burst, never on hz-main. Set `NODE_OPTIONS=--max-old-space-size=4096`.
- Run ESLint on changed files.
- If a test you did not touch fails, check it on the integration branch and report it by name. Do not skip it.

## Screens

- For a phase that changes how something looks, take screenshots at 1440×900 and 390×844, light and dark, of every changed surface. Start from `/dev/adaptive`, which needs no sign-in.
- Save them under `plans/console-interface-standard/reports/NN-screens/`, 300 KB at most each.
- Say plainly in the report which screens you could not open.

## Report

Write `plans/console-interface-standard/reports/<Brief file name>` with Summary, Changes, Changed files, Verification (a table of commands and real results), Deviations, Known limitations and Follow-up actions. If you run out of quota, write the same file as an interrupted report with What remains.
