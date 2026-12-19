# Implementation worker documentation drafts

Issue: PROJ-961 · Plan: Developer documentation publications and source discovery, Phase 1 · Worker: Claude Duet (Opus 5.5)
Decisions: D09, D10

## Objective

Any delegated worker holding `documentation.propose` can save documentation for its project with `docs.write`, whatever the Brief kind. Writes made without `documentation.manage` stay Run drafts until post-merge reconcile promotes them. Callers holding `documentation.manage` keep today's behaviour.

## Where you work

Repository `raheemja/876-projects`. Create branch `fix/implementation-worker-docs-drafts` from `origin/feature/documentation-publications` (the integration branch, which holds this plan). Commit, push and open one pull request from `fix/implementation-worker-docs-drafts` into `main`. Follow the Duet working rules in `plans/documentation-publications/runbook.md`. Edit only:

- `mcp/src/authorization.ts`, `mcp/src/tool-authorization.ts` and their tests
- `apps/api/src/modules/delivery/delivery.worker-authorization.ts`, `apps/api/src/modules/delivery/delivery.delegation-service.ts` and their tests
- `apps/api/src/modules/docs/docs.controller.ts`, `docs.units.ts`, `docs.units.repository.ts`, `docs.unit-publication.repository.ts` and their tests
- `sdk/src/types/docs-units.ts` only to add the `draft` receipt status
- the report file

Do not add a migration. Do not touch `src/` (the web app) or `cli/`.

## Current code

- `mcp/src/authorization.ts` `documentationBriefWriteCapability(config)` (line 142) returns `documentation.propose` only when `principal.role === 'worker'` **and** `principal.briefKind === 'documentation'`. For any other worker it returns null, and `authorizeTool` in `mcp/src/tool-authorization.ts` (line 135) falls through to `MCP_TOOL_POLICY['docs.write']`, which needs `documentation.manage` (`mcp/src/tool-policy.ts` line 171). Implementation workers are refused.
- `apps/api/src/modules/delivery/delivery.worker-authorization.ts`, route `POST /projects/:projectId/docs/units` (from line 1127): orchestrators need `documentation.manage`; workers need `grant.briefKind === 'documentation'` and propose or manage, and every unit source path must sit inside the Brief's `scopePaths` and outside `forbiddenPaths` (`isPathWithinBriefScope`). It sets `input.body.executionId ??= grant.executionId`.
- `WORKER_CAPABILITIES` in `sdk/src/agent-authority.ts` already includes `documentation.propose`. No grant change is needed.
- `apps/api/src/modules/delivery/delivery.delegation-service.ts` (line 233): documentation Briefs must carry `scopePaths` and propose or manage. Implementation Briefs have no docs check.
- `docs.controller.ts` `writeUnits` (line 547) parses `docsWriteUnitsInputSchema` (a strict object in `sdk/src/types/docs-units.ts` line 117) and calls `unitsService.writeUnits`, then `repository.writeBatch` (`docs.units.repository.ts` line 260). `writeBatch` reads the `docs.approval` preference and passes `approvalEnabled` to `docs.unit-publication.repository.ts`. There, each staged draft is either marked `awaitingApproval` (line 261) or published with `publishRevision` (line 275). Receipts come back in `published[]` with `status: 'awaiting-approval' | 'published'` (line 599).
- The delegated caller is on `res.locals.projectsDelegation` (`executionId`, `claims`), read by `actorFromRequest` in `apps/api/src/modules/software/project-access.ts` (line 314). The worker's capabilities are on the grant used by `delivery.worker-authorization.ts`.
- `apps/api/src/modules/docs/docs.merge.ts` `reconcilePostMerge` already verifies Run drafts against live section versions and promotes valid drafts after merge. Drafts must carry `runId` for it to find them.

## Target shape

1. **MCP.** Rename `documentationBriefWriteCapability` to `workerDocsWriteCapability`. It returns `documentation.propose` for any `principal.role === 'worker'` whose capabilities are null or include `documentation.propose`, `documentation.manage` when only manage is held, else null. Update its one caller and the tests.
2. **Server authorization.** In the `POST /projects/:projectId/docs/units` rule, drop the `briefKind === 'documentation'` condition. Keep the project match, the execution id match and the source checks. The scope check applies when the Brief has `scopePaths`. When an implementation Brief has none, accept any source path that `normalizeRepositoryPath` accepts.
3. **Draft-only flag.** Decide draft-only from the verified caller, never from the request body. A request is draft-only when it comes from a delegated worker (`res.locals.projectsDelegation` present and the grant role is worker) and the grant lacks `documentation.manage`. Pass it from the controller as a separate argument: `writeUnits(organizationId, projectId, input, { draftOnly })`, then to `writeBatch` and into `unitHooks`.
4. **Draft behaviour.** In `docs.unit-publication.repository.ts`, when `draftOnly` is true, skip `publishRevision`. Update the staged revision to `state: 'draft'`, `awaitingApproval: false`, `runId` set to the execution's Run (resolve it from `executionId`; if none resolves, fail the batch with `projects/invalid-request`: "Draft documentation needs a Run; start your session on the Run first."), `executionId`, and the publication boundary fields, as the approval branch does. Approval still wins when on: `draftOnly` plus approval gives `awaitingApproval: true`.
5. **Receipts.** Add `'draft'` to the receipt status union. `published[].status` is `'draft'` for draft-only writes. Every receipt carries `pageId`, `revisionId`, `unitKey` and `status`.
6. **Delegation preflight.** In `delivery.delegation-service.ts`, keep the documentation Brief check. Change its message to name the missing capability exactly. Add no check for implementation Briefs; they always hold propose by default.

## Behaviour table

| Caller | Brief kind | Capabilities | Result |
| --- | --- | --- | --- |
| Delegated worker | implementation | default worker set | write accepted; revisions stay `draft` with `runId`; receipts `draft` |
| Delegated worker | documentation | propose | same as above |
| Delegated worker | any | propose removed by the launcher | refused at MCP and server |
| Delegated worker | implementation, with `scopePaths` | default | a source outside scope is refused |
| Orchestrator | any | manage | published as today, or awaiting approval when `docs.approval` is on |
| Person in the web app | n/a | project editor | unchanged |
| Delegated worker, no Run | any | default | refused with the Run message |

## Tests

- MCP: `mcp/src/tool-authorization.test.ts` cases for an implementation worker with propose (allowed), a worker without propose (refused), an orchestrator (manage).
- Server authorization: implementation-worker cases in the delivery worker-authorization tests, including scope enforcement when `scopePaths` exist.
- Docs units: a repository test that a draft-only batch leaves `publishedRevisionId` unchanged, writes `state: 'draft'` with `runId`, and returns `draft` receipts. Another for draft-only plus approval.
- Regression: a test named for the CRM Requests case. A worker on a documentation Brief holding only `documentation.propose` writes 8 units in one batch and gets 8 `draft` receipts, not a refusal.
- A post-merge test, or an extended existing `docs.merge` test, showing a draft written this way is promoted by `reconcilePostMerge`.

Run only the test files you changed or added, with `pnpm vitest run <files>` from the repository root. Do not run the full suite or a repository-wide `tsc`.

## Out of scope

Publications, settings, discovery, guidance text, the web app, deploying.

## Report

Write `plans/documentation-publications/reports/01-implementation-worker-documentation-drafts.md` with these sections: Summary, Changes, Changed files, Verification (commands and results), Deviations, Known limitations. Commit the report on your branch with the code, in its own `docs(plans):` commit.
