Verdict: REQUEST CHANGES (7 Blockers, 9 Should fix, 6 Nits)

Read-only review of all 56 changed and new files outside `plans/` in `git diff HEAD` against `plan.md` sections 5–6, decisions D02/D11/D15, `fix-01-03-sonnet.md`, `fix-01-03-b.md`, and `reports/fix-01-03-report.md`.

## Summary of targeted security & migration checks

- **Person attestation (`person-attestation.ts`, `internal-auth.ts`, `src/lib/clients`)**: A browser without the service credential, a delegated worker (`Bearer pjdt_`), an agent sending `x-issue-actor-type: agent` or `x-876-agent-session`, and a forged `x-actor-user-id` header cannot become a person; `createActorAttestedFetch` replaces/strips caller-supplied `x-actor-session-token` and `x-actor-membership-id`. Session tokens are not logged or forwarded elsewhere in current code (only sent to `projectsApiUrl()`), though `logger.ts` does not redact `x-actor-session-token`. **However**, multi-org web switching (`crm_active_org`) breaks with 403 (Blocker #2), `requireOperatorReadOrInternal` skips `attestVerifiedPerson` (Blocker #3), and routes without `:organizationId` skip the org check (Should fix #1).
- **Decision approval (`delivery.decision-approval.ts`, delivery/docs controllers)**: The 4 delivery decision routes and `docs.controller.ts` (`proposeDecision`, `approve`, `archivePages`, `restorePages`, `deletePages`) require `getSessionUserId(res)` / `getSessionPrincipal(res)`. **However**, `POST /delivery/projects/:projectId/plan-imports` calls `createScopedDecision` with `verifiedPersonId: undefined`, which fails open under a `human` policy (Blocker #4).
- **Private project access (`project-access.ts`, `software.routes.ts`, `plans.routes.ts`)**: Enforced on the 17 guarded `software.routes.ts` endpoints and most of `plans.routes.ts`. **However**, `POST /plans/feedback/:id/resolve` has no guard at all, `createPlanDocumentsRouter` has no `:projectId` param so `project-access.ts:20` fails open as a no-op (Blocker #5), and cross-project software relations (`POST /:entityRef/relations`, `GET /:entityRef/detail`) leak private projects (Blocker #7).
- **PROJ-107 (`agent-session.repository.ts`)**: Clean. The closed-issue auto-cancel branch (`closedIssue`, `closed`, `closedEnded`) is completely removed from `reconcile`, and no other production path cancels live Executions when an Issue closes.
- **Migration `20261125120000_knowledge_state_checks`**: Verified read-only against `127.0.0.1:55444/projects_rehearsal` (Nov 24 dump): existing `projects_software_binding_links` (`software-entity`, `implementation`/`contract`, `high`, `observed`, `null`), `projects_software_entity_relations` (0 rows), and `projects_verifications` (`run`) fit the sets. **However**, `guidance.repository.ts:792` writes `subjectType: 'repository'` into `projects_verifications`, which is outside `projects_verifications_subject_type_check` and will break live DBs with standards-check rows and every subsequent `eight76 guidance check` (Blocker #1).

---

## Blocker

1. **Migration CHECK on `projects_verifications.subject_type` omits `'repository'`** — `apps/api/prisma/migrations/20261125120000_knowledge_state_checks/migration.sql:28-29`, `apps/api/src/modules/guidance/guidance.repository.ts:787-793`
   - Failure scenario: `recordStandardsCheckVerification` (`guidance.repository.ts:792`) inserts `subjectType: 'repository'` into `projects_verifications`, while `projects_verifications_subject_type_check` only permits `('run', 'statement', 'example')`. Any live database containing a guidance standards-check verification fails `prisma migrate deploy` with a CHECK violation, and after migration every `POST /v1/organizations/:organizationId/repositories/:repositoryId/standards-checks` call crashes at insert time.

2. **Web person attestation breaks Projects Cloud for org-switched users (`crm_active_org`) and consumer-realm sessions** — `src/lib/clients/projects.ts:38-41`, `apps/api/src/http/person-attestation.ts:53-56` (with `src/app/api/auth/switch-org/route.ts:43-50`, `src/lib/auth/context.ts:90-101`, `sdk/src/shared/core/auth/session-cookie.ts:54-57`)
   - Failure scenario: Switching organizations in the web app only writes the `crm_active_org` cookie without minting a new `876-session` cookie or `accessToken`. When a user with memberships in `org_A` and `org_B` switches to `org_B` (or a consumer-realm account with `orgId: null` opens `org_B`), `projects.*` calls `/v1/organizations/org_B/...` while unconditionally attaching `x-actor-session-token: session.accessToken`. Because `verified.organizationId` does not match `org_B`, `person-attestation.ts:53-56` returns `403 projects/forbidden` on every API call instead of authorizing the user's membership in `org_B`, locking the user out of the switched organization.

3. **`requireOperatorReadOrInternal` skips `attestVerifiedPerson`, exposing private projects on `GET /projects` and `GET /projects/:projectId`** — `apps/api/src/http/internal-auth.ts:209-225`, `apps/api/src/http/session-auth.ts:169-172`, `apps/api/src/modules/projects/projects.routes.ts:16-24,47-55`
   - Failure scenario: `GET /v1/organizations/:organizationId/projects` and `GET /v1/organizations/:organizationId/projects/:projectId` use `requireInternalKeyOrSession({ operatorRead: true, ... })`, which routes service-credential requests to `requireOperatorReadOrInternal`. When a service credential holds `projects.platform.read` (e.g. a hosted platform credential with read+manage scopes; local mode omits `projects.platform.read` at `local-service.ts:17-22`, hiding this locally), `internal-auth.ts:215-223` sets `res.locals.projectsAuth = { userId: null, role: 'operator-read' }` and calls `next()` without running `attestVerifiedPerson`. `actorFromRequest` (`knowledge.actor.ts:79`) then returns `{ kind: 'service', userId: null }`, so `canReadProject` returns `true` for every private project and leaks private projects to non-member web users.

4. **Plan import HTTP route bypasses `human` decision-approval policy (fail-open `verifiedPersonId: undefined`)** — `apps/api/src/modules/delivery/delivery.decision-approval.ts:28-37`, `apps/api/src/modules/delivery/delivery.controller.ts:1071-1078`, `apps/api/src/modules/delivery/delivery.plan-import.ts:1783-1795`
   - Failure scenario: `assertDecisionApprovalAllowed` (`delivery.decision-approval.ts:30-37`) only treats `verifiedPersonId === null` as unverified and fails open when `verifiedPersonId` is `undefined`. `POST /v1/organizations/:organizationId/delivery/projects/:projectId/plan-imports` (`delivery.routes.ts:520` -> `delivery.controller.ts:1071`) calls `importPlanningFolder` without forwarding `agentCaller` or `verifiedPersonId`, and `delivery.plan-import.ts:1783` calls `phaseService.createScopedDecision` with no `options`. Any bare service credential or agent (`x-issue-actor-type: agent` / `x-876-agent-session`) can submit a decision file with `status: accepted` and create an `accepted` Decision in a project whose `decisionApproval` policy is `'human'`.

5. **Private-project and viewer-write enforcement missing on `POST /plans/feedback/:id/resolve` and silently bypassed on `GET /plans/:planId/documents{,/by-path}`** — `apps/api/src/modules/plans/plans.routes.ts:578-587,591-626`, `apps/api/src/modules/software/project-access.ts:16-20`, `apps/api/src/http/routes.ts:167-170`
   - Failure scenario A: `POST /v1/organizations/:organizationId/projects/:projectId/plans/feedback/:id/resolve` (`plans.routes.ts:578-587`) has no `requireProjectAccess` middleware. A non-member of a private project (or a project `viewer` holding org `projects.edit`) can resolve feedback on a private project and probe feedback existence.
   - Failure scenario B: `createPlanDocumentsRouter` (`plans.routes.ts:591-626`) is mounted at `/v1/organizations/:organizationId/plans` (`routes.ts:167-170`) with no `:projectId` route param. Because `project-access.ts:20` fails open (`if (!organizationId || !projectId) return next()`), `requireProjectAccessByMethod` on `GET /:planId/documents` and `GET /:planId/documents/by-path` is a complete no-op; any non-member can read every plan document of a private project.

6. **Agents can never mark an `agreed` statement `observed: 'differs'` (deadlock between `decidedFieldChanged` and `checkRules`)** — `apps/api/src/modules/software/knowledge.statements.ts:238-239,373-395`
   - Failure scenario: An agreed statement starts with `intent: 'agreed'`, `observed: 'matches'`, `issueId: null`. When code drifts, an agent files an Issue and sends `PATCH /statements/:id` with `{ expectedRevision, observed: 'differs', observedText: '...', issueId: 'iss_1' }`. Because `'issueId'` is in `decidedFieldChanged` (`knowledge.statements.ts:381`), line 389 rejects the agent with `403 projects/knowledge-person-required`. If the agent omits `issueId`, `checkRules` (`knowledge.statements.ts:238`) rejects with `422 projects/knowledge-issue-required`. Agents cannot report code drift on agreed rules at all, violating D02 and `plan.md` section 6.

7. **Cross-project software relations leak and allow linking private projects** — `apps/api/src/modules/software/software.routes.ts:110-117,141-148`, `apps/api/src/modules/software/software.service.ts:590-642,842-855`
   - Failure scenario: `requireProjectAccess` on `software.routes.ts` checks only the route's `:projectId` (public project A). In `relate` (`software.service.ts:844`), `input.toProject` is resolved without checking `canReadProject`, allowing a non-member of private project B to probe and link entities in project B. In `detail` (`software.service.ts:590-642`), cross-project relations are not filtered by `hiddenProjectIds` (unlike `knowledge.understanding.ts:52-55`), so calling `GET /projects/A/software-entities/:entityRef/detail` exposes private project B's `id`, `key`, `name`, and target entity `id`/`key`/`name` to non-members (violating D11 and `plan.md` section 6).

---

## Should fix

1. **`attestVerifiedPerson` skips organization binding when `req.params.organizationId` is absent** — `apps/api/src/http/person-attestation.ts:45-56` vs `apps/api/src/http/session-auth.ts:40-42,91`
   - Failure scenario: Unlike `requireSessionAccess` (`if (!organizationId || verified.organizationId !== organizationId)`), `attestVerifiedPerson` checks `if (organizationId && ...)`. On any `requireInternalKey` route without `req.params.organizationId` (e.g., `/v1/host/*`, `/v1/tenants/*`, `/v1/integration/*`, or a subrouter lacking `mergeParams: true`), a session token from `org_2` populates `res.locals.session`, and `getSessionUserId(res)` returns that user without checking `session.organizationId`. Fail closed when `organizationId` is missing.

2. **`x-actor-session-token` is not in the logger redaction list** — `apps/api/src/platform/logger.ts:6-29`
   - Failure scenario: Nothing logs `req.headers` today, so tokens are not currently leaked, but `SENSITIVE_FIELD_NAMES` explicitly lists `authorization`, `x_api_key`, `x_876_api_key`, `x_internal_key`, and `cookie` while omitting `x-actor-session-token` / `x_actor_session_token` (and `x-876-service-token`). Any future debug/error log that includes headers will emit raw user session tokens in plaintext.

3. **`POST /-/exhibits/describe` blocks viewers (403) while `POST /:planId/feedback` allows viewers to write** — `apps/api/src/modules/plans/plans.routes.ts:80-86,509-517`
   - Failure scenario: `POST /-/exhibits/describe` (`plans.service.ts:130`) is a read-only lookup, but `requireProjectAccessByMethod` demands `'write'` on all non-GET/HEAD requests, returning `403` when a project `viewer` renders plan exhibits. Conversely, `POST /:planId/feedback` creates a feedback record under `requireProjectAccess('read')`, allowing a `viewer` to write unless feedback is an explicit documented exception.

4. **`docs.undecided.ts` `proposeDecision` skips viewer write check on non-private projects** — `apps/api/src/modules/docs/docs.undecided.ts:252-259`
   - Failure scenario: `resolveProjectRef(..., 'write')` only invokes `canWriteProject` when `scopeRow.visibility === 'private' || actor.delegatedProjectId`. A project `viewer` on an `organization`-visible project can call `POST /docs/undecided/:itemId/propose-decision` and create a Decision.

5. **`personReview` in `updateDecision` bypasses finished-Run immutability for non-persons** — `apps/api/src/modules/delivery/delivery.plan-service.ts:1814-1818`
   - Failure scenario: `personReview` checks only `!body.executionId && Object.keys(body).every((key) => key === 'status' || key === 'reviewNote')`, ignoring `options.verifiedPersonId` and `options.agentCaller`. An agent or bare service call that omits `body.executionId` can supersede a Decision or append a `reviewNote` (or accept under default policy) on an already-finished immutable Run.

6. **`eight76 doctor` headroom was wired into `eight76 mcp doctor`, not `eight76 doctor`** — `cli/src/cli.ts:200-285,1313-1321` vs `cli/src/integration/commands.ts:267-277`
   - Failure scenario: `commandDoctor` in `cli/src/cli.ts` is only reached via `eight76 mcp doctor` (`if (group !== 'mcp') return usage(out)` at `cli.ts:1313`). Running `eight76 doctor` executes `runIntegrationCommand('doctor', ...)` -> `runDoctor` (`cli/src/integration/doctor.ts`), which still reports no worker headroom.

7. **`updateExample` no-op PATCH still bumps `revision`, `updatedAt`, and writes an activity event** — `apps/api/src/modules/software/knowledge.parts.ts:197-244`
   - Failure scenario: Unlike `updateStatement` (`knowledge.statements.ts:417`, which returns `{ row: current }` when unchanged), `updateExample` executes `updateMany` even when `edited === false && patch.confirmed === undefined`. Repeating stored fields increments `revision` (causing `409` on concurrent callers with the prior `expectedRevision`), advances `updatedAt`, and appends a bogus `software_example.updated` event.

8. **Statement/example/transition bindings cannot be reviewed or refreshed by locator once staled** — `apps/api/src/modules/software/software.service.ts:948-1000`, `apps/api/src/modules/software/software.repository.ts:416-431,777-796,1093-1107`
   - Failure scenario: `addBinding` now creates links with `ownerType: 'statement' | 'example' | 'transition'`, and `verifiedStatementIds` (`knowledge.statements.ts:69-77`) blocks verification when any `ownerType: 'statement'` link is stale. However, `getBindingLink` (`software.repository.ts:427`), `findBindingLinksByLocator` (`software.repository.ts:790`), and `countStaleBindingsForEntities` (`software.repository.ts:1102`) still hardcode `ownerType: 'software-entity'`. Once a statement binding becomes stale, `POST /:entityRef/bindings/:linkId/review` fails with `400 software-binding-invalid` and reconcile's locator refresh ignores it, leaving the statement permanently stuck unverified.

9. **`docs.gaps.test.ts` real-DB fixture violates the new `verification_state` CHECK** — `apps/api/prisma/migrations/20261125120000_knowledge_state_checks/migration.sql:20-21`, `apps/api/src/modules/docs/__tests__/docs.gaps.test.ts:356`
   - Failure scenario: Running `docs.gaps.test.ts` against `docs_test` (which now has migration `20261125120000_knowledge_state_checks` applied) fails with a Postgres CHECK violation because line 356 inserts `verificationState: 'verified'`, outside `('inferred', 'observed', 'confirmed')`.

---

## Nit

1. **Untrimmed / case-sensitive `x-issue-actor-type` agent check** — `apps/api/src/http/person-attestation.ts:40`, `apps/api/src/modules/delivery/delivery.decision-approval.ts:53`
   - Failure scenario: Both check `header('x-issue-actor-type') === 'agent'` without `.trim().toLowerCase()`, unlike `x-876-agent-session` which is trimmed; a caller sending `'Agent'` or `'agent '` would not match.

2. **Leftover `// closed` mock return entries in PROJ-107 test** — `apps/api/src/modules/agent-sessions/agent-session.repository.test.ts:315,363`
   - Failure scenario: Two `.mockResolvedValueOnce({ count: 0 }) // closed` stubs remain after removing `closedEnded`, leaving unused queued mock values that can obscure call-order bugs if the race test is extended.

3. **`updateExample` allows linking an archived statement; `replaceLifecycle` throws raw `P2002` on duplicate transitions in input** — `apps/api/src/modules/software/knowledge.parts.ts:179-191,630-638,719-756`
   - Failure scenario: `updateExample` looks up `patch.statement` without `archivedAt: null` (unlike `software.repository.ts:1302`), permitting links to archived statements. In `replaceLifecycle`, submitting two transitions with the same `(from, to, trigger)` passes pre-validation and fails mid-transaction with a raw Prisma `P2002` (`500`) against `knowledge.prisma:189` instead of `422 invalid-request`.

4. **Unprefixed UUIDv7 IDs in `delivery.machine-service.ts`** — `apps/api/src/modules/delivery/delivery.machine-service.ts:244,546,575`
   - Failure scenario: `credentialId` and `machineCommand.id` use bare `uuidv7Hex()` without a `prefix_`; this matches their prior unprefixed `randomUUID()` format (safe for compatibility), though new tables follow `prefix_ + UUIDv7`.

5. **Prettier reformat noise in `knowledge.integration.test.ts` and uncalled `migrateBusinessRulePagesToStatements`** — `apps/api/src/modules/software/knowledge.integration.test.ts`, `apps/api/src/modules/docs/docs.units.repository.ts:624-693`
   - Failure scenario: Reformatting the entire `knowledge.integration.test.ts` (~2,427 insertions / 1,181 deletions) hides ~65 lines of new lifecycle/binding tests. `migrateBusinessRulePagesToStatements` still has no production caller and only strips `state: 'draft', awaitingApproval: true` revisions (leaving unsubmitted drafts with legacy `rule`/`status`).

6. **Pre-existing `sendProjectsError` type error in `plans.routes.ts:179` & legacy fixture org ID** — `apps/api/src/modules/plans/plans.routes.ts:179`, `.876/project.json:2`
   - Failure scenario: `plans.routes.ts:179` passes an object literal to `sendProjectsError` (pre-existing `tsc` error in a touched file). `.876/project.json` now uses `org_01a1ff8b315b746da5f6ce43bb774f94`; `cli/src/project-manifest.test.ts:37,51` still uses the old ID as a synthetic isolated fixture (harmless).

---

## Files read

All 56 changed and new files outside `plans/` (plus context files `plans/software-understanding/plan.md`, `decisions/D02-four-kinds-of-truth.md`, `decisions/D11-project-visibility.md`, `decisions/D15-one-home-for-a-rule.md`, `references/launch/fix-01-03-sonnet.md`, `references/launch/fix-01-03-b.md`, `reports/fix-01-03-report.md`, `reports/fix-db1-workers-report.md`, and surrounding callers/guards including `apps/api/src/modules/software/knowledge.actor.ts`, `apps/api/src/http/routes.ts`, `apps/api/src/http/authority.ts`, `apps/api/src/http/scoped-auth.ts`, `apps/api/src/http/error-handler.ts`, `apps/api/src/http/middleware/request-context.ts`, `apps/api/src/application.ts`, `apps/api/src/platform/logger.ts`, `apps/api/src/providers/identity/{local,local-service,oidc}.ts`, `apps/api/src/modules/projects/{projects.routes,projects.controller,project-reads.routes}.ts`, `apps/api/src/modules/delivery/{delivery.routes,delivery.plan-import,delivery.policy-repository,delivery.status-cascade,delivery.execution-service}.ts`, `apps/api/src/modules/docs/docs.approval.ts`, `apps/api/src/modules/guidance/guidance.repository.ts`, `apps/api/src/modules/code/code.check-evidence.ts`, `src/lib/auth/{session,api-context,context,session-cookie}.ts`, `src/app/api/auth/switch-org/route.ts`, `sdk/src/http.ts`, `sdk/src/shared/core/auth/session-cookie.ts`, `mcp/src/handlers.ts`, `cli/src/integration/commands.ts`):

- `.876/project.json`
- `apps/api/prisma/migrations/20261125120000_knowledge_state_checks/migration.sql`
- `apps/api/prisma/schema/delivery.prisma`
- `apps/api/src/http/internal-auth.ts`
- `apps/api/src/http/person-attestation.test.ts`
- `apps/api/src/http/person-attestation.ts`
- `apps/api/src/http/session-auth.ts`
- `apps/api/src/modules/agent-sessions/agent-session.repository.test.ts`
- `apps/api/src/modules/agent-sessions/agent-session.repository.ts`
- `apps/api/src/modules/delivery/__tests__/delivery.brief-review-fixes.routes.test.ts`
- `apps/api/src/modules/delivery/__tests__/delivery.decision-approval.test.ts`
- `apps/api/src/modules/delivery/delivery.controller.ts`
- `apps/api/src/modules/delivery/delivery.decision-approval.ts`
- `apps/api/src/modules/delivery/delivery.historical-repository.ts`
- `apps/api/src/modules/delivery/delivery.machine-service.ts`
- `apps/api/src/modules/delivery/delivery.phase-service.ts`
- `apps/api/src/modules/delivery/delivery.plan-service.ts`
- `apps/api/src/modules/docs/__tests__/docs.propose-decision.actor.test.ts`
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
- `apps/api/src/modules/software/software.obligation-repository.ts`
- `apps/api/src/modules/software/software.repository.ts`
- `apps/api/src/modules/software/software.routes.test.ts`
- `apps/api/src/modules/software/software.routes.ts`
- `apps/api/src/modules/software/software.service.ts`
- `apps/api/src/platform/time-ordered-record-ids.test.ts`
- `cli/src/cli.test.ts`
- `cli/src/cli.ts`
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

- None outside `plans/`. (All 56 changed and new files outside `plans/` were read and reviewed.)
