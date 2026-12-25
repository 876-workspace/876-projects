# Delivery approval

## Objective

A person approves a delivery once, for its Decisions, merges and deploy, and every agent on it can see and rely on that approval.

## Scope

- New: `apps/api/src/modules/delivery/delivery.approval-*.ts`, a Prisma model and one migration
- `apps/api/src/modules/delivery/delivery.decision-approval.ts` and the services that call it, `delivery.routes.ts`, `delivery.schemas.ts`, `delivery.context-service.ts`
- `sdk/src/resources/delivery.ts`, `sdk/src/types.ts`
- `mcp/src/gateway/context.ts`, `mcp/src/operations/`, `cli/src/daemon/launch/worker-prompt.ts` and what replaced it
- `src/app/(app)/goals/[goalId]/page.tsx`, `src/app/(app)/projects/[projectId]/plans/[planId]/page.tsx` and their features
- The tests beside these files

Read `../plan.md`, `../decisions/D03-commit-merge-and-deploy-rights.md` and `../decisions/D04-approval-of-a-delivery.md` first. Phase 5 must be in your branch.

## Requirements

### 1. The record

`DeliveryApproval`: id, tenant, project, exactly one of Goal or Plan, the three scopes as separate true or false values, approver (a user id), note of up to 500 characters, created at, ended at, ended by, and end reason (`withdrawn`, `delivered`, `canceled` or `replaced`). Follow the tenant keys and naming of the other models. A partial unique index allows one active approval per Goal and one per Plan. Approving again replaces the old one and keeps it as history.

### 2. Who may do what

| Caller | Create, change or withdraw | Read |
| --- | --- | --- |
| Signed-in person with the permission to edit the Goal or Plan | Yes | Yes |
| Signed-in person without it | No | As the Goal or Plan |
| Agent, by MCP, command line or delegated token | No | Yes, in its project |
| Service credential, also with an `x-actor-user-id` header | No | Yes |

Use `getSessionUserId` and `hasAgentCallerSignals`, as the Decision rules do, and fail closed. The MCP server and the command line have no operation to create one, only `delivery_approval get` and `list`. The refusal says that a person must approve in the web app, and links to the page.

### 3. Decisions

- On creating an approval that covers Decisions, the proposed Decisions of the delivery become accepted, in one transaction, with the approver as the person who accepted. Decisions of kind `open-question`, or with a title that starts with `OPEN:`, are left out.
- `assertDecisionApprovalAllowed` gets one exception: an execution of type orchestrator, whose Run belongs to that Plan or to a Plan of that Goal, may accept a proposed Decision of the same delivery while an approval with the decisions scope is active. The Decision stores the approval's id and shows "Accepted under the approval by <name>".
- Never covered: open questions, Decisions that a person rejected or changed afterwards, superseding an accepted Decision, and Decisions of another delivery.
- The project policy `decisionApproval` set to `human` still blocks an agent from rejecting. Only acceptance uses the approval.

### 4. End

An approval ends as `delivered` or `canceled` when its Goal or Plan does, in the same transaction as the status change. Reopening the Goal or Plan does not bring it back. Check the state when it is used, and not only when it is read.

### 5. What agents see

`projects_context` and the launch instructions carry one line: "Approved by <name> on <date>: Decisions, merges. Not approved: deploy." Without an approval: "No delivery approval. Ask before you merge or deploy." A Plan's own approval wins over its Goal's. The type decides what the line means: a worker still never merges.

### 6. Screens

On the Goal and the Plan page, in the existing actions area: a button "Approve delivery" opens the existing dialog, with three checkboxes (Decisions, Merges, Deploy), a short sentence under each, an optional note, and the number of Decisions that will be accepted. When active, the page shows who approved what and when, with "Change" and "Withdraw". Use the existing dialog, checkbox and property components. It works at phone width.

## Constraints

- A person's approval is never inferred from a comment, a prompt or a service credential.
- Every change writes an event to the activity of the Goal or Plan.
- No version fields.

## Out of scope

Blocking merges on GitHub, and approvals for a whole project.

## Verification

- `vitest run` on every test file you change and the existing tests of every file you change, with the database tests of the delivery module if your environment has Postgres.
- Typecheck of `sdk`, `cli`, `mcp`, `apps/api` and the web app.
- New tests: every cell of the table in section 2, through HTTP; each excluded Decision; acceptance by a worker, by an orchestrator of another delivery, and after withdrawal, all refused; two people approving at once.
- Screenshots of the dialog and the active state on desktop and phone, in the pull request. If you cannot run the app, say so.

## Deliverables

The code, the tests, the migration and `plans/low-friction-agent-launches/reports/08-delivery-approval.md`.
