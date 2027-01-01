# Approval of a plan

Issues: PROJ-1266, PROJ-1615. Report: `reports/10-approval-of-a-plan.md`.

## Objective

A person approves a plan once, in the web app or in the chat with their orchestrator. Its agreed Decisions are accepted in that moment, and every agent can see what was approved.

Read `../decisions/D05-approval-of-a-plan.md` and `../decisions/D06-decisions-of-delivered-phases.md` first.

## Scope

- `apps/api/prisma/schema/delivery.prisma` with one migration
- New: `apps/api/src/modules/delivery/delivery.plan-approval.ts` and its repository
- `apps/api/src/modules/delivery`: `delivery.decision-approval.ts`, `delivery.status-cascade.ts`, `delivery.plan-service.ts`, `delivery.plan-reconcile.ts`, `delivery.context-service.ts`, `delivery.controller.ts`, `delivery.routes.ts`, `delivery.schemas.ts`, `delivery.serializers.ts`
- `sdk/src/types.ts`, `sdk/src/resources/delivery.ts`, `sdk/src/guidance/charter.ts`, `sdk/src/guidance/seed.ts`
- `mcp/src/operations/catalog.ts`, `mcp/src/gateway`, `mcp/src/planning-tools.ts`, `mcp/src/schemas.ts`
- `cli/src/plans.ts` and its help text
- `src/features/collaboration/components/plan-actions.tsx`, `src/features/decisions/decision-record-view.tsx`, the Goal page, and one route under `src/app/api`

## Faults to repair

| Issue | Fault | Where | What is wrong | Wanted |
| --- | --- | --- | --- | --- |
| PROJ-1615 | Agreed Decisions stay proposed | `delivery.status-cascade.ts`, `cascadeImplementationStart` | It calls `updateDecision` with `verifiedPersonId: null`, because `cascadeImplementationStartSafely` and `cascadeBriefExecutionBoundSafely` pass only the organization. `assertDecisionApprovalAllowed` refuses that always. | The approval accepts them. The start no longer tries. |
| PROJ-1615 | Wrong reason in the notice | `delivery.status-cascade.ts`, `emitApprovalPolicyBlockedNotice` | It says that the project policy is `human`, also when it is `agent`. | The notice says that the plan has no approval yet, and how to record one. |
| PROJ-1266 | No record of an approval | nowhere | Only the text of a chat holds it. | The record of D05. |

Confirm each one in the code first.

## Current code

- `delivery.decision-approval.ts`, `assertDecisionApprovalAllowed`: a caller is a person only with a server-verified session and without signals of an agent. It refuses `accepted` and `superseded` for everybody else before it reads the setting `decisionApproval`.
- `getSessionUserId` gives the verified person. `getActorUserId` in `apps/api/src/http/session-auth.ts` also gives a person that a service credential names in a header. That is a claim and no proof.
- `delivery.plan-reconcile.ts` (`acceptAgreedDecisionsBatched`) already accepts several Decisions in one transaction, with events and with the notices marked as seen.
- `isOpenDecision` tells an open question from an agreed Decision. Use it everywhere.

## Target design

### 1. Records

`DeliveryApproval`:

| Field | Meaning |
| --- | --- |
| `id`, `tenantId`, `projectId` | As in the other models, with the tenant keys |
| `goalId` or `planId` | Exactly one, held by a check in the database |
| `planRevisionId` | The revision of the Plan at that time; null for a Goal |
| `coversDecisions`, `coversMerges`, `coversDeploy` | At least one is true |
| `via` | `web` or `chat` |
| `approvedByUserId` | The person |
| `recordedByExecutionId` | The session, for `chat` only |
| `statement` | The words of the person, 1 to 500 characters; required for `chat`, an optional note for `web` |
| `createdAt`, `endedAt`, `endedByUserId`, `endReason` | `withdrawn`, `replaced`, `delivered` or `canceled` |

A partial unique index allows one active approval for each Goal and each Plan. A new approval ends the old one as `replaced` in the same transaction.

On `Decision`: `acceptedVia` (`person`, `approval` or `delivered`, null for older rows), `approvalId`, `acceptedPhaseId` (Phase 12 writes it) and `acceptedRevision`. The serializer adds `changedSinceAccepted`, true when `currentRevision` is higher than `acceptedRevision`.

### 2. Rights

| Caller | `web` approval, withdraw | `chat` approval | Read |
| --- | --- | --- | --- |
| Signed-in person who may edit the Goal or Plan | Yes | No, they use the button | Yes |
| Signed-in person without that right | No | No | As the Goal or Plan |
| Session of an orchestrator or a single agent: live, without a parent, no delegated credential, with a known person who may edit the Plan | No | Yes, Decisions only, and only when the setting is `agent` | Yes |
| Worker, sub-agent or delegated credential | No | No | In its project |
| Service credential without a session | No | No | Yes |

The server takes the person of a chat approval from the stored owner of the session, never from the body of the request. When the session, its owner, the right or the setting cannot be read, the answer is a refusal. Each refusal says what to do: approve on the page of the Plan, with the link.

`assertDecisionApprovalAllowed` keeps its present rules for a direct change of one Decision. Only the new service accepts through an approval, by one internal function that takes the approval and cannot be reached by a route.

### 3. What an approval accepts

In one transaction, with the rows locked: every proposed Decision of the Plan, its phases and its open Runs that is not an open question and is not named in `except`. `except` holds Decision ids or numbers, for "approved, except the one about storage". The answer lists what was accepted, what stayed and why.

An approval of a Goal covers the Plans of that Goal. A Decision that is added later stays proposed. The answer of the next import and `projects_context` say how many are new since the approval. Approving again accepts them and keeps the old approval as history.

Withdrawing ends the approval. Accepted Decisions stay accepted, and a person can change each one as today.

An approval ends as `delivered` or `canceled` in the transaction that ends its Goal or Plan. Check this when it is used too.

### 4. Ways to record it

- API: `POST` and `GET /delivery/plans/:planId/approvals`, the same for Goals, and `POST /delivery/approvals/:approvalId/withdraw`, with the guards of the routes beside them.
- MCP: the workflow `plan.approve` with `plan`, `statement` and `except`, and the resource `delivery_approval` with `get` and `list`. There is no way to withdraw or to cover merges or deploy.
- Command line: `eight76 plans approve <plan> --said "<words>" [--except <number>…]`.
- Web: see 6.

The same call twice with the same words and no new Decision changes nothing and answers with the existing approval.

### 5. What agents read

`projects_context` and the launch instructions carry one line, for example: "Approved by <name> on 2027-01-01 in chat: 7 Decisions. New since then: 1. Not approved: merges, deploy." Without an approval: "This plan has no approval yet. When the person approves it, record it with plan.approve in the same turn."

Change `charter.ts` and `seed.ts`: an orchestrator records an approval in the turn in which the person gives it, after the last import, with the exact words. A question, praise or "continue" is no approval; then it asks. Replace "Starting implementation accepts agreed Decisions" with the rule of D05 and D06 in every copy in this repository.

### 6. Screens

On the page of a Plan and of a Goal, in the existing area for actions: the button "Approve plan" or "Approve goal". It opens the existing dialog with three checkboxes (Decisions, Merges, Deploy), one sentence under each, an optional note, and the list of Decisions that will be accepted. Open questions stand below it as not included.

With an active approval the page shows who, when, how and what, with "Change" and "Withdraw". A chat approval shows the words and the session. The page of a Decision says what its acceptance rests on, and "Changed since it was accepted" where that is true.

Use the existing dialog, checkbox, property and button components. Add no color, font size or icon. It works at 360 pixels.

### 7. Removal

`cascadeImplementationStart` still starts the Run and the Plan and still names open questions that hold back a Brief. Delete its acceptance of Decisions, the options for a person that nobody passed, and the acceptance in step 1b of the reconcile. Phase 13 adds the new correction there.

## Tests to write

| Case | Expected |
| --- | --- |
| Each cell of the table of rights, through HTTP | As written there |
| A chat approval whose body names another person | The owner of the session is stored |
| A chat approval that asks for merges or deploy | Refused, nothing written |
| Chat approval with the setting `human`, and with a setting that cannot be read | Refused, with the way to approve |
| A plan with an agreed, an open, a rejected and an excepted Decision | Only the agreed one is accepted |
| A Decision added after the approval | Proposed, counted as new |
| A Decision whose text changes after its acceptance | Accepted, and changed since then |
| Two approvals at the same time | One active, one replaced, each Decision accepted once |
| An error halfway | No approval and no accepted Decision |
| Start of a Run without an approval | Run and Plan start, Decisions stay, one notice with the right reason |
| Withdrawal, then a new Decision | It stays proposed |

## Constraints

- Rights never get wider for a worker. An agent still cannot accept one Decision by itself.
- The statement is private to people who can read the Plan. It never goes into a log, a title or a notice.
- Phase 11 changes the import and Phase 12 the start from Issues. Leave both alone.

## Out of scope

- Blocking a merge on GitHub or a deploy. The approval is information for agents there.
- An approval for a whole project.

## Acceptance criteria

- [ ] After "approved, go" and one call, every agreed Decision of the plan is accepted and names its approval.
- [ ] A worker cannot record an approval by any route, tool or command.
- [ ] No text in the product says that a chat approval was signed or verified.
- [ ] No rule in this repository says any more that the start alone accepts Decisions.

## Verification

`pnpm test:api:delivery-db` and `pnpm test:api:plans-db` with PostgreSQL, the tests of each changed file in `apps/api`, `sdk`, `mcp`, `cli` and the web app, the migration on an empty and on a filled database, and the typecheck of every changed package. Put pictures of the dialog and the active state at 360 and 1280 pixels in the pull request if a script can take them. Otherwise say so, and the orchestrator takes them.
