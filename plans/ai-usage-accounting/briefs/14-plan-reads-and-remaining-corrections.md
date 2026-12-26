# Plan reads in usage and remaining corrections

## Objective

Usage code reads Plans through the plans module, the documentation tests describe the current rules, and the written rules agree with the pull request check.

## Scope

Work in `/root/wt/ai-usage-fix` on powerhouse, on the branch that is checked out there. Its earlier corrections are committed, and its packages are installed.

- `apps/api/src/modules/plans/plans.reads.ts`
- `apps/api/src/modules/delivery/delivery.usage-filters.ts`
- `apps/api/src/modules/delivery/delivery.usage-labels.ts`
- `apps/api/src/modules/delivery/delivery.usage-records.integration.test.ts`
- `apps/api/src/modules/docs/__tests__/docs.units.integration.test.ts`
- `AGENTS.md`
- `.agents/skills/git-workflow/references/procedure.md`
- `plans/ai-usage-accounting/reports/14-plan-reads-and-remaining-corrections.md`

A test that mocks the changed reads may change too.

## Requirements

### Plan reads

`src/modules/__tests__/module-boundaries.test.ts`, "queries Plans tables only from the plans module", fails because the two usage files call `prisma.plan.findMany`. Do not change that test.

1. In `delivery.usage-filters.ts`, replace the query under `if (query.planId)` with `listPlanIdsByRef` from `../plans/index.js`. It returns ids, matches an id or a key, and takes the readable projects.

| `query.projectId` | `projectIds` of the reader | Projects to pass |
| --- | --- | --- |
| Set (already checked with `readable`) | Any | Only that project |
| Not set | A list, also an empty one | That list |
| Not set | `undefined` | `undefined`, every project |

   `preferId` and `only` keep working on `{ id }` rows. Zero matches stay `projects/plan-not-found`. Two matches stay `projects/usage-filter-ambiguous`. An exact id wins over a key.

2. In `delivery.usage-labels.ts`, replace the query under `case 'plan'` with `listPlanTitles`. Give that function an optional third parameter `projectIds?: readonly string[]`, with the same condition as `listPlanIdsByRef`. Its other callers stay as they are.

An empty list must return nothing. It must never mean every project: this filter is what hides the name of a plan in a private project. Leave the `planPhase` queries alone, because the rule covers only Plan, PlanRevision and PlanAssociation.

### Re-read test

"replaces what a finished re-read did not find, except background and other sessions" in `delivery.usage-records.integration.test.ts` fails on a real database. It expects `older-reader` at the end, but the old record `old_other` belongs to the session `before-clear`, and the new record `earlier` covers that session. By the rule of Phase 13 the old record no longer counts, so the code is right.

Give `old_other` a session that no new record names, so that the test still proves that an old record of a session nobody read again counts and gives the reason `older-reader`. The totals in the middle of the test then include it: 6 requests and 5,005 input tokens, with the reason `older-reader`. Do not change product code.

### Approval test

"keeps readers and search on published content until approval, replacing pending revisions" still fails on a real database, at the check that every page of the batch `pending` has the status `awaiting-approval`. Phase 13 corrected its sample page, but could not run it.

The test turns approval on with `vi.mocked(preferences.resolveForProject)` and the key `docs.approval`. Commit `a68178353`, "Resolve documentation settings from one policy", changed how the setting is read. Find what `writeUnits` reads now, starting at `docs.units.repository.ts`.

- When the test no longer sets what the code reads, correct the setup of the test. Keep every assertion.
- When a project with approval turned on really publishes without approval, stop on this test and say so in the report. That is a defect of the product.

### Refusal test

"rolls the entire batch back when one unit fails content validation" expects a rule that the product no longer has. `docs.units.repository.ts` refuses a page with errors and stores the valid pages of the same batch, on purpose. The code is right.

Change the test and its name so that it proves the current rule: of one valid and one invalid page, `result.error` is null, `result.data.errors` names the invalid `unitKey` with `httpStatus` 422, `result.data.published` holds only the valid page, and no page with the invalid `unitKey` is stored. The valid page must meet the page rules, so move the `endpoint` sample of the approval test to where both tests can use it. Do not change product code.

### Written rules

`scripts/check-pr-policy.mjs` now requires a line `Issues:` in the body with keys, or `Issues: none` with a reason. It refuses a key in the title.

- `AGENTS.md`, "Protected Git operations": keep keys out of PR titles and branch names, and end the Summary with the `Issues:` line.
- `procedure.md`, "PR Best Practices" and "PR Description Template": the same. Keep the rule that a GitHub number is never derived from a key.

Change only these sentences.

## Constraints

- Do not commit or push.
- Use only the databases `docs_test` and `delivery_test` on `127.0.0.1:55438`. They are throwaways. Port 5432 holds live data: never connect to it.
- Other tests run on this machine. Do not run `eight76 check` or a full test suite.
- No new test for the plan reads: the boundary test and the database tests of usage cover them.

## Out of scope

Everything else in the usage work, and the lint errors in `cli/src/daemon/index.ts`, which main has too.

## Verification

Run these in `apps/api`:

- `pnpm exec vitest run src/modules/__tests__/module-boundaries.test.ts`
- `pnpm exec vitest run src/modules/delivery/delivery.usage src/modules/plans`
- `PROJECTS_TEST_DATABASE_URL=postgresql://postgres@127.0.0.1:55438/docs_test pnpm exec vitest run --config vitest.docs-db.config.ts`, with no failure
- `PROJECTS_TEST_DATABASE_URL=postgresql://postgres@127.0.0.1:55438/delivery_test pnpm exec vitest run --config vitest.delivery-db.config.ts usage`, with no failure
- `NODE_OPTIONS=--max-old-space-size=6144 pnpm typecheck`
- `pnpm exec eslint` on the changed TypeScript files
- `git diff --check`

## Deliverables

The changes, uncommitted, and the report with the sections Summary, Cause, Fix, Changed files, Verification and Known limitations.
