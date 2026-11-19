# Phase 3b: Docs on for every project, approval off

Role: implementer. Model: Gemini Argon high (small Brief). Owns: `apps/api/src/modules/docs/docs.project-config.ts`, `docs.project-config.repository.ts`, their tests, one Prisma migration file (data backfill), and the default value in the module registry where the docs module's default is defined (find it with `grep -rn "docs" apps/api/src/modules/module-state | head`).

## Binding decisions
- D07: docs module on by default for every project; approval off; pages publish after validation. Clients, deliveries, time and finance stay optional.

## Steps
1. Find where a project's enabled modules and the docs approval setting default (`grep -rn "approval" apps/api/src/modules/docs/docs.project-config*.ts` and the module-state module). Set the docs module default to enabled and approval default to off. Prove: the existing tests for those files pass after updating expected defaults.
2. Migration file `<timestamp>_docs_default_on` that enables the docs module and turns approval off for every existing project that has no explicit setting. Prove: `pnpm --filter ./apps/api exec prisma validate`.
3. Add a test: a new project has docs enabled and approval off. Prove: `pnpm vitest run` on the touched test files and `pnpm tsc --noEmit -p apps/api`.
