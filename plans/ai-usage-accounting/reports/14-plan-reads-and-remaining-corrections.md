# Plan reads in usage and documentation publishing rules

## Summary

Usage filters and labels now read Plans through the Plans module. The documentation tests use the project policy and check partial publication. The PR instructions match the policy script.

## Cause

Usage queried Plan tables directly. The old usage fixture shared a session with a newer observation. The approval fixture set a retired preference, and the refusal test expected the entire batch to fail. The PR instructions excluded keys from the body.

## Fix

The filter passes the selected project or the reader's project list to the Plan lookup. The title lookup accepts the same restriction, including an empty list. The legacy observation now belongs to an unread session. The approval test stores the project review policy. The mixed batch test checks both invalid content and malformed Markdoc. The PR template places the Issues line at the end of Summary.

## Changed files

- `apps/api/src/modules/plans/plans.reads.ts`
- `apps/api/src/modules/delivery/delivery.usage-filters.ts`
- `apps/api/src/modules/delivery/delivery.usage-labels.ts`
- `apps/api/src/modules/delivery/delivery.usage-records.integration.test.ts`
- `apps/api/src/modules/docs/__tests__/docs.units.integration.test.ts`
- `AGENTS.md`
- `.agents/skills/git-workflow/references/procedure.md`
- `plans/ai-usage-accounting/reports/14-plan-reads-and-remaining-corrections.md`

## Verification

From `apps/api` unless noted.

- `pnpm exec vitest run src/modules/__tests__/module-boundaries.test.ts` passed all 7 tests.
- `pnpm exec vitest run src/modules/delivery/delivery.usage src/modules/plans` passed 177 tests and skipped 49.
- `PROJECTS_TEST_DATABASE_URL=postgresql://postgres@127.0.0.1:55438/delivery_test pnpm exec vitest run --config vitest.delivery-db.config.ts usage` passed all 39 tests.
- `PROJECTS_TEST_DATABASE_URL=postgresql://postgres@127.0.0.1:55438/docs_test pnpm exec vitest run --config vitest.docs-db.config.ts` passed all 42 tests.
- `NODE_OPTIONS=--max-old-space-size=6144 pnpm typecheck` passed.
- `pnpm exec eslint src/modules/plans/plans.reads.ts src/modules/delivery/delivery.usage-filters.ts src/modules/delivery/delivery.usage-labels.ts src/modules/delivery/delivery.usage-records.integration.test.ts src/modules/docs/__tests__/docs.units.integration.test.ts` exited 0 with a missing Next.js pages directory warning.
- `git diff --check` passed.
- `node --input-type=module` invoked `checkPrPolicy` with the template. Both a key list and `Issues: none, repository maintenance` passed.

## Known limitations

The first documentation run returned 400 for the checklist fixture. The repository uses 422 for malformed Markdoc. Both cases now have explicit assertions. The Brief excludes the workspace-wide check while other tests share the host. The initial Projects context requests timed out. A retry confirmed the assignment.
