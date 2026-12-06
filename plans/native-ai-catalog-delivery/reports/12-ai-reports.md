## Typecheck fixes

Initialized the execution list tree filter and narrowed the completion assertion to a number. Added a query regression test. The catalog merge call and input shape match `main`; its reported type error is baseline and was not changed.

The execution list still lacks the family descendant CTE and the `lp` join required by its effort filter. The requested initialization alone does not make those filtered SQL queries executable; this needs follow-up.

- `PNPM_CONFIG_VERIFY_DEPS_BEFORE_RUN=false pnpm exec vitest run src/modules/reports --maxWorkers=1`: killed before completion; an initial version of the new test failed before correction.
- `PNPM_CONFIG_VERIFY_DEPS_BEFORE_RUN=false pnpm exec vitest run src/modules/reports/__tests__/reports-ai-repository.test.ts --maxWorkers=1`: passed, 11 tests.
- `PNPM_CONFIG_VERIFY_DEPS_BEFORE_RUN=false pnpm exec vitest run src/modules/reports/__tests__/report-executors.test.ts --maxWorkers=1`: worker exited unexpectedly before tests ran.
- `NODE_OPTIONS=--max-old-space-size=5120 node node_modules/typescript/bin/tsc --noEmit -p .`: killed, exit 137, before diagnostics. A retry with 2048 MB was also killed.
- `docs.check`: API overview contract requirement remains open for the orchestrator; the test changes need no documentation.
