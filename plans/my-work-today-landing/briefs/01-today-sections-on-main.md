# Today sections on current main

Issue: PROJ-875 · Report: `plans/my-work-today-landing/reports/01-today-sections-on-main.md`

## Objective

The change in pull request #454 (`origin/feat/my-work-today-sections`) works on current `main`.

## Requirements

- [ ] Run `git merge --no-commit --no-ff origin/feat/my-work-today-sections`.
- [ ] Two test files conflict: `calendar.test.ts` and `sdk/src/resources/my-work.test.ts`. `main` removed many tests on purpose. Keep `main`'s version of each file and add only the cases that cover this change.
- [ ] Compare the merged files with the pull request. Nothing of its code may be lost: `sectionStates`, `completedToday` and `resolveAgentWorkState` must all exist and be used.
- [ ] Every query must keep the tenant filter and the limit to readable projects. Name each query and its filters in the report.
- [ ] Change no screen.

## Verification

- `pnpm --filter @876/projects-api run generate`, then `pnpm --filter @876/projects-api exec vitest run src/modules/calendar src/modules/agent-sessions`
- `pnpm --filter @876/projects exec vitest run src/resources/my-work.test.ts`
- `pnpm exec vitest run --config vitest.config.ts src/features/home src/features/my-work`
- `pnpm --filter @876/projects typecheck`, then `NODE_OPTIONS=--max-old-space-size=8192 pnpm --filter @876/projects-api typecheck`

## Constraints

- Follow `AGENTS.md`. Change nothing the requirements don't name.
- Don't commit, push or start other agents. Leave the changes in the worktree. If you merge, leave the merge uncommitted (`git merge --no-commit`).
- Port 5432 on this machine is a live database. Never connect to it, and never run a migration against any database.
- If a requirement can't be met as written, stop that part and say why in the report.

## Deliverables

The uncommitted change, and the report with one row per check: the command and the result you saw.
