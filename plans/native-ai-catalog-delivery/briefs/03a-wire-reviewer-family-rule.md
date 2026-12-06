# Wire the catalog family rule into acceptance checks

Issue: PROJ-357 · Plan: Native AI catalog, Phase 3 (continuation) · Worker: any, small

## Objective

Phase 3 added `reviewerSatisfiesWithCatalog` in `apps/api/src/modules/delivery/delivery.execution-policy.ts`, which lets a reviewer's model family satisfy a policy through the family tree (`findModelFamilyAncestors`). It left the caller unchanged, so acceptance checks still use the old prefix rule. Switch the caller.

## Where you work

`apps/api/src/modules/delivery/delivery.execution-policy-service.ts` and its test, `apps/api/src/modules/delivery/__tests__/delivery.execution-policy-service.test.ts`.

## Steps

1. In `checkAcceptance`, replace the call to `reviewerSatisfies(...)` with `await reviewerSatisfiesWithCatalog(...)`, passing what it needs. Make the surrounding function async if it is not.
2. Add a test: a reviewer whose model family is a child of the required family satisfies the policy; one in an unrelated family does not; a family with no catalog row falls back to the prefix rule.
3. Run only `npx vitest run src/modules/delivery/__tests__/delivery.execution-policy-service.test.ts src/modules/delivery/__tests__/delivery.execution-policy.test.ts --maxWorkers=1` from `apps/api`, with `PROJECTS_DATABASE_URL` and `PROJECTS_DIRECT_DATABASE_URL` set to `postgresql://invalid:invalid@127.0.0.1:9/none`.

## Constraints

No full typecheck or suite. Don't commit, push, switch branches, stash or reset.

## Deliverables

The change and a report with the command, result and observed or not run.
