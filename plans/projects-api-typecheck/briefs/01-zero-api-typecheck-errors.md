# Zero API typecheck errors

Phase 1 · Issue PROJ-1130 · Worktree `/root/wt/projects-api-tsc`, branch `fix/projects-api-typecheck`. Read `plans/projects-api-typecheck/plan.md`.

## Goal
`pnpm generate && tsc --noEmit` in `apps/api` exits 0, with behaviour unchanged.

## How
1. Run `pnpm generate` in `apps/api`, then `NODE_OPTIONS=--max-old-space-size=8192 pnpm exec tsc --noEmit`. This machine may kill full tsc. If it does, typecheck module by module with a temporary tsconfig that `extends` the real one and `include`s one module folder (delete the temporary files after). Work through every module named in the plan, then any others the full run shows.
2. Fix each error at its cause. Production code: the type or call is wrong; fix it so runtime behaviour matches what the tests and callers expect. Tests: fixtures and mocks follow the current types; no `as any`, no `@ts-expect-error`, no `@ts-ignore`, no loosening of a production type to make a test pass.
3. Where a test's types reveal a real production bug, fix the bug and list it in the report.
4. Where an error cannot be fixed without a product decision, leave it, and list file, line, error and the choice needed.
5. Run vitest on every test file you changed and on the test files next to every production file you changed.
6. prettier and eslint on changed files.

Don't commit, push, deploy, run migrations or write to any database.

## Report
`plans/projects-api-typecheck/reports/01-zero-api-typecheck-errors.md`: errors fixed by module, production bugs found, anything left with reasons, checks with observed results.
