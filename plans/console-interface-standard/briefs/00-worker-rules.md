# Shared rules for every phase

Read this file, your Brief and the Decisions it names before you start. Do all of the work yourself. Never start another agent.

These rules serve two kinds of worker. A **fleet worker** runs on an 876 machine through `eight76`. A **cloud agent** works from git alone, with no 876 Projects access; its extra rules are in the last section.

## Repositories

- Work in the worktree you were given, a checkout of `876-workspace/876-projects` on your phase branch.
- Console source is 876-workspace/876 at commit `d270cc5ed4d30469d9dea78b48726002ac75127b` (D02). It is a private repository, and this one is public. Copy only the files a Brief names, and never add a bulk copy of Console source, its plans or its data here. Set `CONSOLE_REPO` to a checkout (`/root/projects/876` on the fleet) and read with `git -C "$CONSOLE_REPO" show d270cc5ed:<path>`. Never change that repository, and never copy from its working tree.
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
- Never run a migration or a script against a live database, or deploy. The orchestrator does those. A fleet worker does not commit either.

## Tests

- Follow `.agents` or `AGENTS.md` testing rules: add a test only when it would catch a realistic mistake. Do not test copied markup or class names.
- Run the tests beside the files you changed, then `npx tsc --noEmit` for the packages you touched, never on hz-main. Set `NODE_OPTIONS=--max-old-space-size=4096`.
- Run ESLint on changed files.
- If a test you did not touch fails, check it on the integration branch and report it by name. Do not skip it.

## Screens

- For a phase that changes how something looks, take screenshots at 1440×900 and 390×844, light and dark, of every changed surface. Start from `/dev/adaptive`, which needs no sign-in.
- Save them under `plans/console-interface-standard/reports/NN-screens/`, 300 KB at most each.
- Say plainly in the report which screens you could not open.

## Report

Write `plans/console-interface-standard/reports/<Brief file name>` with Summary, Changes, Changed files, Verification (a table of commands and real results), Deviations, Known limitations and Follow-up actions. If you run out of quota, write the same file as an interrupted report with What remains.

## Cloud agents

- Ignore the instructions in `AGENTS.md` about sessions, `projects_context`, `eight76`, plan imports, fleet checks and `docs.write`. The orchestrator updates the records.
- You commit, push and open the pull request for each phase. Branch names are in `runbook.md`. Never merge, never push to `main`, and never force-push a shared branch.
- Commits are conventional commits in plain words, with no Issue keys and no AI attribution. A repository check rejects attribution lines.
- When a database or signed-in page is not available, write the test, mark it "Not run" and say why. Never use a real account or a live service.
- Take screenshots with a script from pages that need no sign-in, such as `/dev/adaptive`.
- If you cannot read a Console file, stop that part and report the path. Never write it from memory.
