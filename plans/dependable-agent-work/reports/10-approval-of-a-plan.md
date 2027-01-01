# Report of Phase 10: approval of a plan

Issues: PROJ-1266, PROJ-1615

## Summary

A person approves a Plan or a Goal once, with the button in the web app, or, for the Decisions of one Plan, in the chat with their orchestrator (`plan.approve`, `eight76 plans approve`). The agreed Decisions are accepted in the same transaction, and agents read one line about what was approved. The start of a Run no longer accepts anything.

## Cause

Both faults of PROJ-1615 were confirmed in the code. `cascadeImplementationStartSafely` passed no verified person, so `assertDecisionApprovalAllowed` refused every acceptance. The notice named the policy `human` as a constant.

## Changes

- Table `projects_delivery_approvals` and four fields on `Decision`, in the migration `20270101130000_delivery_approvals`. Checks hold one target, what a chat approval may cover and how an approval ends. Partial unique indexes allow one active approval for each Plan and Goal. Two triggers end an approval in the transaction that ends its Plan or Goal.
- `delivery.plan-approval.ts` and its repository: rights, acceptance, withdrawal, the line for agents. Six routes, and three of them readable by a worker.
- `cascadeImplementationStart` starts the Run and the Plan, keeps the notices about open questions, and says that no approval exists. The acceptance in the reconcile is deleted.
- A direct acceptance by a person records `acceptedVia: person` and the revision. The serializer adds `changedSinceAccepted`.
- SDK `delivery.approvals`, MCP `plan.approve` and `delivery_approval.get`/`list`, `eight76 plans approve`.
- The rule "Starting implementation accepts agreed Decisions" is replaced in `charter.ts`, `seed.ts`, `agent-instructions.ts` and `.agents/rules/projects/delivery-lifecycle.md`.
- Web: the approval on the page of a Plan and of a Goal, and on the page of a Decision what its acceptance rests on.

## Own decisions

- A session that another agent launched (`launchedByExecutionId`) and a session on a Brief that is not an orchestrator cannot record an approval. The Brief asks for "without a parent"; a worker can lack a parent.
- A chat approval is also refused when the credential names another person than the owner of the session.
- The API reads and drops `approvedByUserId` in a body, and refuses every other unknown field, so that a misspelled `except` does not accept more than intended.
- An exception that names no Decision of the Plan refuses the whole approval.
- An exception by number means the number that 876 shows, not the number of the file in a plan folder.
- "New since then" counts agreed proposed Decisions that were added after the approval, not open questions.
- The line for agents sits in the header of the resume block of a Brief, inside its size limit.
- A project with the setting `human` gets the line "The person approves it with "Approve plan" on its page", not the advice to call `plan.approve`.
- The goal page shows the approval to people with `delivery.view`.
- One size limit of the MCP went from 6000 to 6100 characters (`describeAll`): the answer was full, and it holds only operation names.
- `eight76 plans approve` refuses a shell with a delegation token, a Brief or a parent execution before it looks for a session.
- The notice at the start of a Run says that Decisions were added after the approval only when at least one proposed Decision, not owned by Git, was created after the latest approval that covers Decisions. Otherwise it says that some Decisions are still proposed. With the setting `human` it points at the page of the Plan instead of `plan.approve`.
- The line about new Decisions is added to the answer of an import in the controller. The import itself is unchanged, as Phase 11 owns it.

## Files outside the scope

Back-relations in `plans.prisma`, `project.prisma`, `tenant.prisma`, `work-structure.prisma`; `http/errors.ts`; `platform/ids.ts`; `delivery.access.ts`, `delivery.repository.ts`, `delivery.phase-service.ts`, `delivery.execution-service.ts`, `delivery.managed-delegation-service.ts`, `delivery.service.ts`, `delivery.work-context-service.ts`, `delivery.worker-authorization.ts`; `work-handoffs.agent-service.ts`; `vitest.delivery-db.config.ts`; `mcp/src/tool-policy.ts`, `mcp/src/gateway/limits.ts`; `cli/src/cli.ts`, `cli/src/plans-batches.ts`, `cli/README.md`; `agent-instructions.ts`; `delivery-lifecycle.md`; `plans-data.tsx`, `goal-detail-data.tsx`, the Decision page, two new components and `lib/client/approvals.ts`.

## Checks

Database: a PostgreSQL 18 cluster made for this phase (port 55610, databases with names ending `_test10`), removed afterwards. The suites ran through a temporary config that only changed the address. `pnpm generate` ran first. Suites went through `eight76 heavy`; single test files during the work ran directly.

| Check | Result |
| --- | --- |
| Migration on an empty database, `prisma migrate deploy` | Applied |
| Migration on a filled database (one accepted and one proposed Decision) | Applied; both rows unchanged, new fields empty, revision 1 |
| `test:delivery-db`, whole suite | 536 passed, 6 failed, see below. Run before the last edits to the approval service, the notice and the reconcile imports |
| Rerun of the failed files with the approval test, on the final approval code | 73 passed, 3 failed; the report backfill that had timed out passed |
| The 3 remaining failures on a clean copy of `HEAD` | The same 3 fail |
| `test:plans-db` | 23 passed |
| API unit tests: `vitest run` on `modules/delivery`, `work-handoffs`, `plans`, `agent-sessions`, `http` | 2143 passed, 503 skipped (database tests) |
| `sdk`: `vitest run` | 2191 passed |
| `mcp`: `vitest run` | 1215 passed, 3 expected failures |
| `cli`: `vitest run src/plans src/charter src/cli` | 76 passed; `src/plans` again after the last fix, 55 passed |
| Web: `vitest run` on decisions, collaboration, `app/api/_lib`, goals and the project overview test | 177 passed |
| `tsc --noEmit` in `apps/api`, `sdk`, `mcp`, `cli` and the web app | Clean |
| `eslint` on changed files | No errors; older unused-variable warnings remain |
| `prettier --check` | No file that was formatted before is left unformatted |

The 6 failures of the whole delivery suite:

- 2 in `module-state.migration.integration.test.ts` need the database to be named `delivery_test` on port 55438. Not run.
- 1 report backfill timed out while the machine was loaded, and passed alone.
- 3 fail on `HEAD` too; see the findings.

The new approval test has 26 cases. It passed again on the final code, in a second temporary cluster that was removed too: 26 passed. The new tests were not run against the old code, except that the old start and reconcile tests failed on the new code before they were rewritten.

## Not run and left over

- No pictures at 360 and 1280 pixels: the screens need a signed-in app with Core, and no script here takes them. The orchestrator takes them. The screens were typechecked and were not opened in a browser.
- The documentation pages of the Brief (data model, six endpoints, SDK resource and methods) are not published: the delegated credential may not check or write docs.
- The shared rules are not published to 876 Projects; the runbook does that at release.
- A Decision that a delivered phase accepts (`delivered`, `acceptedPhaseId`) is written by Phase 12. The rule text already names it.
- The launch prompt of the daemon does not carry the approval line; see the findings.
