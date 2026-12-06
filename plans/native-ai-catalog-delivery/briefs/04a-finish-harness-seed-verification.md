# Finish the harness-only seed and its tests

Issue: PROJ-358 · Plan: Native AI catalog, Phase 4 (continuation) · Worker: Gemini `gemini-4-neon` high on agy3

## Objective

Phase 4 moved the catalog seed to harnesses, harness model bindings, providers and organizations, deleted the code model catalog (`sdk/src/delivery-catalog.ts` and `sdk/src/ai-catalog/seed/models/*`), and made the service read harnesses and routes from the repository. The worker was killed by the out-of-memory killer during verification, so some tests still expect the old code fallback. Fix them and confirm Phase 4's requirements. Don't redo the deletion. Read Brief `04-harness-only-seed.md` for the requirements, and the Phase 4 changes with `git show HEAD`.

## Where you work

Tests in `apps/api/src/modules/ai-catalog/__tests__/` and `sdk/src/ai-catalog/seed/`, plus any file the checks below show still imports a deleted symbol.

## Facts you need

- `ai-catalog.reads.test.ts` (lines ~60–72) calls `getHarness('org_1', key)` for `muse` and `muse-code` and expects the harness `muse-code`. It passed because the service used to fall back to the code catalog. The service now reads `repository.findHarness`, which the test mocks to return null, so the test fails with "expected { … } to be null". Two tests fail.
- The service no longer imports `resolveHarnessKey` from `@876/projects/shared/ai-branding/index`. Decide whether alias resolution (`muse` to `muse-code`) still works through the catalog's harness aliases; if the repository has an alias lookup, use it, and if not, state in the report that it was lost and where it was handled before.

## Steps

1. Update `ai-catalog.reads.test.ts`: mock `repository.findHarness` to return the `muse-code` row for the key `muse-code`, and the alias lookup (or whatever the service now uses) for `muse`. Keep both cases if alias resolution still works; otherwise keep `muse-code` and report the lost alias.
2. Search for leftover uses of deleted symbols: `grep -rn "DELIVERY_MODELS\|findDeliveryModel\|delivery-catalog\|seed/models" apps sdk cli src mcp --include=*.ts --include=*.tsx --include=*.json`. Fix each.
3. Run `npx vitest run src/modules/ai-catalog src/scripts --maxWorkers=1 --exclude '**/*.integration.test.ts'` in `apps/api` and `npx vitest run src/ai-catalog --maxWorkers=1` in `sdk`, with `PROJECTS_DATABASE_URL` and `PROJECTS_DIRECT_DATABASE_URL` set to `postgresql://invalid:invalid@127.0.0.1:9/none`. Everything must pass.
4. In the report, list the harnesses the seed now holds and the models it holds (it should hold none).

## Constraints

- No typecheck of any package, no full suite, no `eight76 heavy`. The last worker was killed by the memory killer running a typecheck.
- Don't commit, push, switch branches, stash or reset.

## Deliverables

The fixes and a report with each command, result and observed or not run.
