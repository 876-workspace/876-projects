Verdict: APPROVE WITH COMMENTS (0 Blockers, 3 Should fix, 4 Nits)

Read-only second review of all 72 changed and new files outside `plans/` in commit `462579aa` (`git show 462579aa`; uncommitted changes from concurrent workers ignored) against `plan.md` sections 5–6, decisions D02/D11/D15, `fix-01-03-sonnet.md`, `fix-01-03-b.md`, `fix-01-03-c.md`, `reports/review-01-03-report.md`, and `reports/fix-01-03-report.md`.

## Summary of targeted security, migration & first-review verification

- **Person attestation (`person-attestation.ts`, `internal-auth.ts`, `agent-capture.auth.ts`, `session-auth.ts`, `platform/logger.ts`, `src/lib/clients/*`)**: Verified fixed (B2, B3, S1, S2, N1).
  - Browsers without a service credential, delegated workers (`Bearer pjdt_`), agent callers (`x-issue-actor-type: agent` trimmed/case-insensitive or `x-876-agent-session`), forged `x-actor-user-id`/`x-actor-membership-id` headers, and routes without `:organizationId` cannot become a verified person.
  - `attestVerifiedPerson` now verifies the token (`verifySessionToken`) and checks membership in the path `organizationId` via `resolveSessionAccess` without comparing `verified.organizationId`, keeping org switching (`crm_active_org`) and consumer-realm sessions working while returning `403` for non-members and `401` for invalid tokens.
  - Wired into `requireInternalKey`, `requireOperatorReadOrInternal` (`GET /projects` and `GET /projects/:projectId`), and `requireCaptureWrite`; `createActorAttestedFetch` replaces/strips caller-supplied `x-actor-session-token` and only targets `projectsApiUrl()`; `logger.ts` redacts `x-actor-session-token`, `x_actor_session_token`, `x-876-service-token`, and `x_876_service_token`.
- **Decision approval (`delivery.decision-approval.ts`, delivery & docs controllers/services)**: Security enforcement verified fixed (B4, S5, N1), with two non-security regressions noted under Should fix (#1, #2).
  - `assertDecisionApprovalAllowed` requires `verifiedPersonId: string | null` and fails closed on `null`, empty string, or runtime `undefined`. `DecisionCaller` defaults to `NOT_A_PERSON`.
  - All 4 delivery decision routes, `importPlan`, `finalizeRun`, `docs.controller` (`proposeDecision`, `approve`, `archivePages`, `restorePages`, `deletePages`) pass `getSessionUserId(res)` / `getSessionPrincipal(res)`. `personReview` on finished Runs requires a non-empty `verifiedPersonId` and neither `agentCaller` nor `systemActor`.
  - Remaining issues: non-person plan imports containing superseded Decision chains under a `human` policy abort mid-import (Should fix #1), and 4 untouched call sites fail `tsc --noEmit` after `verifiedPersonId` became required on `DecisionCaller` (Should fix #2).
- **Private project access (`project-access.ts`, `software.routes.ts`, `software.service.ts`, `plans.routes.ts`, `docs.undecided.ts`)**: Verified fixed (B5, B6, B7, S3, S4).
  - `requireProjectAccess` fails closed (`404`) whenever `organizationId` or `projectId` cannot be resolved.
  - All 17 guarded `software.routes.ts` endpoints (plus `/:entityRef/understanding` via `resolveProjectScope`), every route in `createPlansRouter` (including `POST /feedback/:id/resolve` with `'write'` and `POST /-/exhibits/describe` with `'read'`), and both `createPlanDocumentsRouter` routes (via `requireProjectAccessVia(projectIdOfPlan)`) enforce private-project hiding and viewer write denial.
  - `docs.undecided.ts` checks `canWriteProject`/`canReadProject` for every actor on both `organization` and `private` projects.
  - `software.service.ts` `relate` checks `resolveProjectScope(..., actor, 'write')` on `input.toProject`, and `detail` filters relations against `hiddenProjectIds` before resolving `otherProjects`.
  - `knowledge.statements.ts` removed `issueId` from `decidedFieldChanged`, so agents can report `observed: 'differs'` with a linked Issue on `agreed` statements while keeping all decided fields person-only.
- **PROJ-107 (`agent-session.repository.ts`, `agent-session.repository.test.ts`)**: Verified clean (N2 fixed; both leftover `// closed` mock stubs removed).
- **Migration `20261125120000_knowledge_state_checks` & schema baseline**: Verified fixed (B1, S9).
  - `projects_verifications_subject_type_check` now permits `('run', 'statement', 'example', 'repository')`, matching all production writers (`code.check-evidence.ts`, `delivery.repository.ts`, `guidance.repository.ts`) and guarded by `verification-subject-check.test.ts`.
  - Read-only check against `127.0.0.1:55444/projects_rehearsal` confirmed all existing rows fit every CHECK (`software_binding_links`: `software-entity`, `high`, `implementation`/`contract`, `observed`, `null`; `software_entity_relations`: 0 rows; `verifications`: `run`). All `knowledgeSource` writers use `null`, `'decision'`, `'glossary'`, or `'glossary-map'`.
  - Test fixtures updated in `docs.gaps.test.ts` and `software-binding-moves.integration.test.ts`.
- **Remaining first-review items**: S6 (`eight76 doctor` headroom via shared `cli/src/integration/headroom.ts`), S7 (`updateExample` no-op PATCH returns current row without writing), S8 (`entityBindingOwnerFilter` wired into `getBindingLink`, `findBindingLinksByLocator`, `countStaleBindingsForEntities`, and `retargetPathBinding` — with read-path discovery gap noted in Should fix #3), N3 (`updateExample` excludes archived statements; `replaceLifecycle` rejects duplicate `(from, to, trigger)` with 422), N6 (`plans.routes.ts:183` `sendProjectsError` fixed). N4 (unprefixed `credentialId`/`machineCommand.id`) and N5 (`knowledge.integration.test.ts` formatting; uncalled `migrateBusinessRulePagesToStatements`) remain intentional / orchestrator-deferred.

---

## Blocker

None.

---

## Should fix

1. **Plan import aborts mid-import on superseded Decision chains under a `human` policy for non-person callers** — `apps/api/src/modules/delivery/delivery.plan-import.ts:1789-1818,1886-1909`, `apps/api/src/modules/delivery/delivery.plan-service.ts:1851-1864`
   - Failure scenario: A project sets `decisionApproval: 'human'`. A CLI, MCP, or agent caller (no `verifiedPersonId`) imports a planning folder containing `D01` (`status: superseded` or `accepted`) and `D02` (`supersedes: 1`). At `delivery.plan-import.ts:1789-1799`, `assertDecisionApprovalAllowed` rejects `'accepted'` for the non-person caller, so `D01` is created with `status: 'proposed'` instead of `'accepted'`. Then at lines 1897–1901 (`// Supersedes`), `importPlanningFolder` unconditionally calls `planService.updateDecision(organizationId, targetId, { status: 'superseded', supersededById: currentId })`. Because `updateDecision` (`delivery.plan-service.ts:1853-1863`) only allows `accepted -> superseded` and rejects `proposed -> superseded`, the import fails with `422 projects/decision-transition-invalid` after partially writing the Decisions. Skip superseding a target that was downgraded to `proposed` (or record it as pending review).

2. **Required `verifiedPersonId` on `DecisionCaller` introduces 4 new TypeScript errors in untouched call sites** — `apps/api/src/modules/delivery/delivery.status-cascade.ts:1350-1355`, `apps/api/src/modules/delivery/__tests__/delivery.decision-service.test.ts:325,367`, `apps/api/src/modules/glossary/glossary.sync.test.ts:884`
   - Failure scenario: Commit `462579aa` changed `updateDecision`'s 4th argument type to `DecisionCaller` with a required `verifiedPersonId: string | null`, and updated `delivery.status-cascade.test.ts` and `delivery.decision-approval.test.ts`, but left `{ systemActor: true }` at `delivery.status-cascade.ts:1354` and `{ actorUserId: ... }` at `delivery.decision-service.test.ts:325,367` and `glossary.sync.test.ts:884` without `verifiedPersonId`. Although runtime behavior fails closed (`typeof undefined !== 'string'`), `tsc --noEmit` in `apps/api` regresses by +3 net errors (`242 -> 245` after fixing `plans.routes.ts:179`). Add `verifiedPersonId: null` (or `'usr_approver'` / `'usr_editor'` in the tests) at all 4 sites.

3. **Statement, example, and transition bindings are still omitted from entity binding reads (`listBindings`), hiding their `linkId`s from review** — `apps/api/src/modules/software/software.repository.ts:47-60,364-374`, `apps/api/src/modules/software/software.service.ts:594`
   - Failure scenario: `addBinding` creates links with `ownerType: 'statement' | 'example' | 'transition'`, `countStaleBindingsForEntities` now counts them when stale, and `POST /:entityRef/bindings/:linkId/review` now accepts them via `entityBindingOwnerFilter`. However, `listBindings` (`software.repository.ts:370`, used by `GET /:entityRef/detail` at `software.service.ts:594`) and path-filtered `list` (`software.repository.ts:51`) still hardcode `ownerType: 'software-entity'`, and no other read API lists statement/example/transition binding links. Once a statement or transition binding goes stale, a maintainer or UI inspecting `GET /:entityRef/detail` cannot see the binding or discover its `linkId` to call `reviewBinding`, unless it was saved at creation time.

---

## Nit

1. **Duplicate daemon status call in `mcp doctor` and `process.env` bypass of `io.env` in `headroom.ts`** — `cli/src/cli.ts:221,269`, `cli/src/integration/headroom.ts:10-25`, `cli/src/integration/commands.ts:277`
   - Failure scenario: In non-JSON mode, `commandDoctor` calls `daemonHeadroom(env)` at `cli.ts:221` and then calls `headroomLine(env)` at `cli.ts:269`, issuing two identical daemon socket IPC calls instead of formatting the already-fetched `headroom`. Separately, `daemonHeadroom` passes `process.env` instead of the caller's `env` map (`io.env` from `commands.ts:274`) to `daemonPaths(env.homeDir, process.env)`, so a caller or test overriding `PROJECTS_DAEMON_DIR` via `IntegrationIo.env` hits the ambient process daemon socket instead.

2. **Delivery Decision create/update controllers still accept `x-actor-user-id` for `decidedByUserId` and `revisionAuthor`** — `apps/api/src/modules/delivery/delivery.controller.ts:818,829,859,888,978`
   - Failure scenario: Unlike `docs.controller.ts:265` (`proposeDecision`, which switched `actorUserId` to `getSessionUserId(res)`), the four delivery Decision endpoints still pass `actorUserId: getActorUserId(req, res)`. Under a `human` policy this cannot bypass approval (and a verified session overrides the header), but under the default `agent` policy or on `proposed` creations, a bare service credential sending `x-actor-user-id: usr_forged` records `usr_forged` as `decidedByUserId` / `revisionAuthor.userId`.

3. **Pre-existing untrimmed / case-sensitive agent check in `getFeedbackAuthorId`** — `apps/api/src/modules/plans/plans.routes.ts:74`
   - Failure scenario: Unlike `person-attestation.ts:42` and `delivery.decision-approval.ts:65`, `getFeedbackAuthorId` checks `req.header('x-issue-actor-type') === 'agent'` without `.trim().toLowerCase()` and does not check `x-876-agent-session`; a service-key agent sending `' Agent '` or `x-876-agent-session` plus `body.authorUserId` can post plan feedback.

4. **Pipe-delimited transition duplicate key & minor query inconsistency** — `apps/api/src/modules/software/knowledge.parts.ts:643-645`, `apps/api/src/modules/software/software.repository.ts:434-437`, `apps/api/src/modules/docs/docs.units.repository.ts:631-698`
   - Failure scenario: `replaceLifecycle` concatenates `${t.from}|${t.to}|${t.trigger}` (harmless unless a `trigger` contains `|`, though `JSON.stringify` avoids ambiguity); `entityBindingOwnerFilter` omits `projectId` on `lifecycleTransition.findMany` (harmless because `entityIds` are already project-scoped, unlike `resolveBindingOwner` at line 1341 which passes `projectId`); `migrateBusinessRulePagesToStatements` still has no production caller (pending orchestrator decision to run via script or delete).

---

## Files read

All 72 changed and new files outside `plans/` in commit `462579aa` (inspected at `462579aa` via `git show`, ignoring working-tree edits from other workers), plus context files (`plans/software-understanding/plan.md`, `decisions/D02-four-kinds-of-truth.md`, `decisions/D11-project-visibility.md`, `decisions/D15-one-home-for-a-rule.md`, `references/launch/{review-01-03,review-01-03-2,fix-01-03-sonnet,fix-01-03-b,fix-01-03-c}.md`, `reports/{review-01-03-report,fix-01-03-report}.md`) and surrounding callers/contracts (`apps/api/src/http/routes.ts`, `apps/api/src/providers/{index,hosted-compose,identity/local,identity/local-auth,identity/oidc}.ts`, `apps/api/src/modules/delivery/{delivery.historical-routes,delivery.status-cascade,delivery.repository,__tests__/delivery.decision-service.test,__tests__/delivery.test}.ts`, `apps/api/src/modules/guidance/{guidance.controller,guidance.repository}.ts`, `apps/api/src/modules/portal/portal-auth.ts`, `apps/api/src/modules/agent-capture/agent-capture.routes.ts`, `apps/api/src/modules/docs/{docs.routes,docs.init.repository,docs.reads.repository}.ts`, `apps/api/src/modules/code/code.check-evidence.ts`, `apps/api/src/modules/glossary/{glossary.service,glossary.sync,glossary.sync.test}.ts`, `apps/api/src/modules/software/{knowledge.actor,software.reconcile,software.system-map}.ts`, `apps/api/prisma/schema/knowledge.prisma`, `sdk/src/types/providers.ts`, `src/lib/auth/{session,api-context,context}.ts`, `src/lib/clients/credential.ts`, `src/app/api/projects/[projectId]/docs/approve/route.ts`, `src/features/docs/docs-bulk-server.ts`, `src/features/projects/docs/maintain-page-detail.ts`):

- `.876/project.json`
- `apps/api/prisma/migrations/20261125120000_knowledge_state_checks/migration.sql`
- `apps/api/prisma/schema/delivery.prisma`
- `apps/api/src/http/internal-auth.ts`
- `apps/api/src/http/person-attestation.test.ts`
- `apps/api/src/http/person-attestation.ts`
- `apps/api/src/http/session-auth.ts`
- `apps/api/src/modules/agent-capture/agent-capture.auth.ts`
- `apps/api/src/modules/agent-sessions/agent-session.repository.test.ts`
- `apps/api/src/modules/agent-sessions/agent-session.repository.ts`
- `apps/api/src/modules/delivery/__tests__/delivery.brief-review-fixes.routes.test.ts`
- `apps/api/src/modules/delivery/__tests__/delivery.decision-approval.test.ts`
- `apps/api/src/modules/delivery/__tests__/delivery.status-cascade.test.ts`
- `apps/api/src/modules/delivery/__tests__/verification-subject-check.test.ts`
- `apps/api/src/modules/delivery/delivery.controller.ts`
- `apps/api/src/modules/delivery/delivery.decision-approval.ts`
- `apps/api/src/modules/delivery/delivery.historical-repository.ts`
- `apps/api/src/modules/delivery/delivery.machine-service.ts`
- `apps/api/src/modules/delivery/delivery.phase-service.ts`
- `apps/api/src/modules/delivery/delivery.plan-import.test.ts`
- `apps/api/src/modules/delivery/delivery.plan-import.ts`
- `apps/api/src/modules/delivery/delivery.plan-reconcile.ts`
- `apps/api/src/modules/delivery/delivery.plan-service.ts`
- `apps/api/src/modules/delivery/delivery.run-finalize.ts`
- `apps/api/src/modules/docs/__tests__/docs.gaps.test.ts`
- `apps/api/src/modules/docs/__tests__/docs.propose-decision.actor.test.ts`
- `apps/api/src/modules/docs/__tests__/docs.undecided.test.ts`
- `apps/api/src/modules/docs/docs.controller.ts`
- `apps/api/src/modules/docs/docs.reads.ts`
- `apps/api/src/modules/docs/docs.undecided.ts`
- `apps/api/src/modules/docs/docs.units.repository.ts`
- `apps/api/src/modules/plans/plans.access.routes.test.ts`
- `apps/api/src/modules/plans/plans.documents.routes.test.ts`
- `apps/api/src/modules/plans/plans.feedback.test.ts`
- `apps/api/src/modules/plans/plans.routes.test.ts`
- `apps/api/src/modules/plans/plans.routes.ts`
- `apps/api/src/modules/software/__tests__/software-relations.test.ts`
- `apps/api/src/modules/software/knowledge.auth.routes.test.ts`
- `apps/api/src/modules/software/knowledge.business-rule-render.test.ts`
- `apps/api/src/modules/software/knowledge.business-rule-sync.test.ts`
- `apps/api/src/modules/software/knowledge.example-update.test.ts`
- `apps/api/src/modules/software/knowledge.integration.test.ts`
- `apps/api/src/modules/software/knowledge.parts.ts`
- `apps/api/src/modules/software/knowledge.statements.ts`
- `apps/api/src/modules/software/knowledge.understanding.coverage.test.ts`
- `apps/api/src/modules/software/knowledge.understanding.ts`
- `apps/api/src/modules/software/knowledge.verified.test.ts`
- `apps/api/src/modules/software/project-access.ts`
- `apps/api/src/modules/software/software-binding-moves.integration.test.ts`
- `apps/api/src/modules/software/software.binding-repair.repository.ts`
- `apps/api/src/modules/software/software.controller.ts`
- `apps/api/src/modules/software/software.obligation-repository.ts`
- `apps/api/src/modules/software/software.repository.ts`
- `apps/api/src/modules/software/software.routes.test.ts`
- `apps/api/src/modules/software/software.routes.ts`
- `apps/api/src/modules/software/software.service.ts`
- `apps/api/src/platform/logger.ts`
- `apps/api/src/platform/time-ordered-record-ids.test.ts`
- `cli/src/cli.test.ts`
- `cli/src/cli.ts`
- `cli/src/integration/commands.ts`
- `cli/src/integration/doctor.test.ts`
- `cli/src/integration/headroom.ts`
- `mcp/src/schemas.test.ts`
- `mcp/src/schemas.ts`
- `scripts/database-schema-baseline.json`
- `sdk/src/agent-authority.ts`
- `sdk/src/types/knowledge.ts`
- `sdk/src/types/software.ts`
- `src/lib/clients/actor-attested-fetch.test.ts`
- `src/lib/clients/actor-attested-fetch.ts`
- `src/lib/clients/projects.ts`

## Files not read

- None outside `plans/`. (All 72 changed and new files outside `plans/` in commit `462579aa` were read and reviewed.)
