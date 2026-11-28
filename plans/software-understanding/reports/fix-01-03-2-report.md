# Fixes from the second review of 462579aa

Scope: Should fix 1, Should fix 2, and Nits 1, 2, and 3 from `reports/review-01-03-2-report.md` on branch `feature/software-understanding` in `/root/projects/876-projects`.

Out of scope (untouched): Should fix 3, Nit 4, and all forbidden paths (`apps/api/src/modules/software/`, `apps/api/src/modules/docs/`, `apps/api/prisma/`, `src/`).

---

## Findings and Changes

### Should fix 1 — Non-person plan import on superseded Decision chains under `human` policy

- **What changed:**
  - `apps/api/src/modules/delivery/delivery.plan-import.ts:1765-1776,1804-1807`: cached per-import decision-approval check (`isDecisionApprovalBlocked`) calling `assertDecisionApprovalAllowed({ projectId, status: 'accepted', executionId: null, verifiedPersonId: input.verifiedPersonId ?? null })`.
  - `apps/api/src/modules/delivery/delivery.plan-import.ts:1893-1928`: in `// Supersedes`, only transition `status: 'superseded'` when `targetDec.status === 'accepted'` and `!(await isDecisionApprovalBlocked())`. When a target was downgraded to `proposed` (or already `proposed`) or the caller is a non-person under a `human` policy (even if `targetDec` is already `accepted`), call `planService.updateDecision(organizationId, targetId, { supersededById: currentId })` without setting `status: 'superseded'`, recording the supersede link as pending review and finishing without a 422.
  - `apps/api/src/modules/delivery/delivery.plan-service.ts:1866-1903`: kept `proposed -> superseded` rejected with `422 projects/decision-transition-invalid` while allowing `{ supersededById }` without a status change on a `proposed` Decision, and extended target validation (`projects/decision-supersede-invalid` for missing, self, cross-project, or rejected targets) so pending supersede links are validated too.
- **Tests:**
  - `apps/api/src/modules/delivery/delivery.plan-import.test.ts:1519-1641` (`records pending supersede link without superseding or 422 when a non-person imports a supersede chain under human policy`): covers fresh import with `D01` (`status: accepted` and `status: superseded`) + `D02` (`supersedes: 1`) for `verifiedPersonId: null` and `undefined`, non-person import when `D01` is already `accepted`, and verified-person import still accepting & superseding normally.
    - **Before fix (observed):** failed with `422 projects/decision-transition-invalid`.
    - **After fix (observed):** passed (55/55 in `delivery.plan-import.test.ts`).
  - `apps/api/src/modules/delivery/__tests__/delivery.decision-service.test.ts:594-657` (`10. pending supersede link on a proposed Decision stores supersededById without changing status and validates the target`): verifies real `updateDecision` rejects `proposed -> superseded`, rejects self/cross-project pending `supersededById` with `projects/decision-supersede-invalid`, and saves valid `{ supersededById }` while keeping `status: 'proposed'`.
    - **Before fix (observed):** failed (`selfLink.error?.code` was `undefined` instead of `projects/decision-supersede-invalid`).
    - **After fix (observed):** passed (10/10 in `delivery.decision-service.test.ts`).

### Should fix 2 — Missing `verifiedPersonId` at 4 `DecisionCaller` call sites

- **What changed:**
  - `apps/api/src/modules/delivery/delivery.status-cascade.ts:1354`: `{ systemActor: true, verifiedPersonId: null }`.
  - `apps/api/src/modules/delivery/__tests__/delivery.decision-service.test.ts:325`: `{ actorUserId: 'usr_editor', verifiedPersonId: 'usr_editor' }`.
  - `apps/api/src/modules/delivery/__tests__/delivery.decision-service.test.ts:367`: `{ actorUserId: 'usr_approver', verifiedPersonId: 'usr_approver' }`.
  - `apps/api/src/modules/glossary/glossary.sync.test.ts:884`: `{ actorUserId: 'user_owner', verifiedPersonId: 'user_owner' }`.
- **Tests & Typecheck:**
  - `apps/api` `pnpm typecheck` (`NODE_OPTIONS=--max-old-space-size=6144`):
    - **Before fix (observed):** `248` total TS errors, including all 4 `TS2345` `DecisionCaller` errors at the 4 sites above (`33` total errors across files I edited).
    - **After fix (observed):** `252` total TS errors — **0** `DecisionCaller` errors remaining, **0** errors added by this change (`29` errors across files I edited, an exact `-4` delta). The `+8` increase in total repo errors (`248 - 4 + 8 = 252`) comes from concurrent-worker edits in untouched files (`project-overview.service.ts`, `project-portfolio.service.ts`, `project-foundations.integration.test.ts`, `teams.routes.test.ts` referencing `projectCollaborator`).
  - `apps/api/src/modules/delivery/__tests__/delivery.status-cascade.test.ts:1395-1412,2769-2781`: tightened assertions from `{ systemActor: true }` to `{ systemActor: true, verifiedPersonId: null }`.
    - **Before fix (observed):** `advances proposed Run...` failed because `updateDecision` was called with `{ systemActor: true }` without `verifiedPersonId: null`.
    - **After fix (observed):** `advances proposed Run...` passed.
  - `apps/api/src/modules/glossary/glossary.sync.test.ts`: passed (5/5).

### Nit 1 — Duplicate daemon `status` RPC in `mcp doctor` and `io.env` bypass in `headroom.ts`

- **What changed:**
  - `cli/src/integration/headroom.ts:10-37`: added optional `processEnv: Record<string, string | undefined> = process.env` parameter to `daemonHeadroom` and `headroomLine` and passed `processEnv` to `daemonPaths(env.homeDir, processEnv)`; extracted `formatHeadroomLine(headroom)` so callers can format already-fetched headroom without a second RPC.
  - `cli/src/cli.ts:44,222,270`: imported `formatHeadroomLine`, passed `process.env` to `daemonHeadroom(env, process.env)`, and replaced `await headroomLine(env)` with `formatHeadroomLine(headroom)`.
  - `cli/src/integration/commands.ts:277`: passed `io.env` to `headroomLine(env, io.env)`.
- **Tests:**
  - `cli/src/cli.test.ts:151-194` (`calls daemon status only once in mcp doctor non-JSON mode and prints the fetched headroom`): listens on a local Unix daemon socket, counts `status` RPC calls, and asserts `statusCalls === 1` and formatted headroom output.
    - **Before fix (observed):** failed (`expected 2 to be 1`).
    - **After fix (observed):** passed (15/15 in `cli.test.ts`).
  - `cli/src/integration/doctor.test.ts:458-510` (`passes io.env to headroom lookup instead of reading ambient process.env`): listens on a Unix daemon socket in a separate temp dir supplied only via `io.env.PROJECTS_DAEMON_DIR` and asserts `statusCalls === 1` and formatted headroom output.
    - **Before fix (observed):** failed (`expected 0 to be 1`).
    - **After fix (observed):** passed (16/16 in `doctor.test.ts`).

### Nit 2 — Delivery Decision endpoints read `decidedByUserId` / `revisionAuthor` only from verified session

- **What changed:**
  - `apps/api/src/modules/delivery/delivery.controller.ts:820-900,974-990`: in `createDecision`, `createPlanDecision`, `createPhaseDecision`, and `updateDecision`, set both `actorUserId` and `verifiedPersonId` from `getSessionUserId(res)` instead of `getActorUserId(req, res)` (matching `docs.controller.ts:266-267`), so `x-actor-user-id` is never used for `decidedByUserId` or `revisionAuthor`.
- **Tests:**
  - `apps/api/src/modules/delivery/__tests__/delivery.brief-review-fixes.routes.test.ts:701-752,879-972`: tightened the 4 Decision endpoint assertions in Item 8 and added `delivery Decision create/update endpoints take actorUserId from verified session only, never x-actor-user-id` covering all 4 routes with both bare service credential + `x-actor-user-id: usr_forged` (expects `actorUserId: null, verifiedPersonId: null`) and verified `x-actor-session-token` + `x-actor-user-id: usr_forged` (expects `actorUserId: 'usr_verified', verifiedPersonId: 'usr_verified'`).
    - **Before fix (observed):** failed (`received actorUserId: "usr_forged"`, expected `null`).
    - **After fix (observed):** passed (5/5 in `delivery.brief-review-fixes.routes.test.ts`).

### Nit 3 — Reuse `person-attestation.ts` agent check in `getFeedbackAuthorId`

- **What changed:**
  - `apps/api/src/http/person-attestation.ts:19-41,62`: extracted `hasAgentCallerSignals(header, locals)` and `isAgentRequest(req, res)` (checking `projectsDelegation`, trimmed/case-insensitive `x-issue-actor-type === 'agent'`, and trimmed `x-876-agent-session`) and used `isAgentRequest(req, res)` in `attestVerifiedPerson`.
  - `apps/api/src/modules/delivery/delivery.decision-approval.ts:2,64`: delegated `isAgentCaller` to `hasAgentCallerSignals` from `person-attestation.ts` so the check has one owner.
  - `apps/api/src/modules/plans/plans.routes.ts:14,74`: replaced the inline untrimmed/case-sensitive check in `getFeedbackAuthorId` with `isAgentRequest(req, res)`.
- **Tests:**
  - `apps/api/src/modules/plans/plans.feedback.test.ts:186-225` (`rejects padded/cased agent header and agent-session header even with a service credential and authorUserId`): tests `x-issue-actor-type: ' Agent '`, `x-876-agent-session: 'agex_1'`, and `'  agex_2  '` over HTTP `POST /:planId/feedback` (expects `403 projects/forbidden`) and directly on `getFeedbackAuthorId` (expects `null`).
    - **Before fix (observed):** failed (`{"x-issue-actor-type":" Agent "}: expected 404 to be 403` because `getFeedbackAuthorId` allowed the request through to `service.createFeedback`).
    - **After fix (observed):** passed (13/13 in `plans.feedback.test.ts`).

---

## Verification Commands and Real Results

All test commands ran with `PROJECTS_DATABASE_URL=postgresql://postgres:localtest@127.0.0.1:55444/projects_test`, `PROJECTS_DIRECT_DATABASE_URL=$PROJECTS_DATABASE_URL`, `env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID`, `--maxWorkers=1`, one suite at a time through `eight76 heavy`.

| Check | Command | Result | Notes |
| --- | --- | --- | --- |
| Baseline `apps/api` typecheck | `eight76 heavy --class check -- bash -lc 'cd apps/api && NODE_OPTIONS=--max-old-space-size=6144 pnpm typecheck'` | **248 TS errors** | Confirmed all 4 `DecisionCaller` TS2345 errors (`delivery.status-cascade.ts:1354`, `delivery.decision-service.test.ts:325,367`, `glossary.sync.test.ts:884`); 33 total errors in files I later edited. |
| Pre-fix RED tests (all 5 fixes) | Targeted `vitest run` on each new/updated test via `eight76 heavy --class test` | **All 7 targeted tests failed as expected** | Observed exact pre-fix failures for Should fix 1 (`422`), Should fix 1 target validation (`undefined`), Should fix 2 (`{ systemActor: true }`), Nit 2 (`usr_forged`), Nit 3 (`404` instead of `403`), Nit 1a (`2` vs `1` RPCs), Nit 1b (`0` vs `1` RPCs). |
| API `src/http` suite | `eight76 heavy --class test -- ... npx vitest run src/http --maxWorkers=1` | **PASS** (10 passed files, 80 passed tests, exit 0) | Observed. |
| API `src/modules/plans` suite | `eight76 heavy --class test -- ... npx vitest run src/modules/plans --maxWorkers=1` | **PASS** (15 passed, 1 DB-gated skipped; 117 passed, 13 skipped; exit 0) | Observed. |
| API `src/modules/delivery` suite | `eight76 heavy --class test -- ... npx vitest run src/modules/delivery --maxWorkers=1` | **83 passed, 15 skipped, 5 failed** (1185 passed, 143 skipped, 20 failed; exit 1) | 4 files (19 tests) failed solely due to concurrent database phase 3 worker edits in `delivery.policy-repository.ts` (`findFirst` vs mocked `findUnique`) and `delivery.policy-service.ts` (`updatePolicy(tenantId, projectId, ...)`): `delivery.development-policy-rules.test.ts` (2), `delivery.plan-reconcile.test.ts` (11), `delivery.verification-evidence.test.ts` (1), `delivery.status-cascade.test.ts` (5 — `advances proposed Run...` with my `verifiedPersonId: null` assertion passed). The 1 failure in `delivery.plan-import.test.ts` was a missing `setDefaults()` in Part 3 of my new test; fixed and re-run below. |
| Re-run `delivery.plan-import.test.ts` & `glossary.sync.test.ts` | `eight76 heavy --class test -- ... npx vitest run src/modules/delivery/delivery.plan-import.test.ts src/modules/glossary/glossary.sync.test.ts --maxWorkers=1` | **PASS** (2 passed files, 60 passed tests, exit 0) | Observed. |
| CLI `src/integration` & `src/cli.test.ts` | `eight76 heavy --class test -- ... cd cli && npx vitest run src/integration src/cli.test.ts --maxWorkers=1` | **PASS** (10 passed files, 143 passed tests, exit 0) | Observed. |
| Re-run `delivery.brief-review-fixes.routes.test.ts` + eslint | `eight76 heavy --class test --key delivery-routes-test -- ... npx vitest run src/modules/delivery/__tests__/delivery.brief-review-fixes.routes.test.ts --maxWorkers=1 && npx eslint ...` | **PASS** (1 passed file, 5 passed tests, 0 eslint errors, exit 0) | Observed after adding `appId: 'projects'` to `SessionAccess` mock. |
| Final `apps/api` typecheck | `eight76 heavy --class check --key apps-api-tsc-final -- bash -lc 'cd apps/api && NODE_OPTIONS=--max-old-space-size=6144 pnpm typecheck'` | **252 TS errors** (0 `DecisionCaller` errors; 29 in my changed files, down from 33; 0 added by me) | Observed; `+8` delta vs baseline is strictly from concurrent worker's `projectCollaborator` edits in untouched files. |
| `cli` typecheck | `cd cli && pnpm typecheck` (inside `eight76 heavy`) | **PASS** (0 errors, exit 0) | Observed. |
| Targeted eslint (`apps/api` & `cli` changed files) | `eslint` on the 13 changed `apps/api` files and 5 changed `cli` files | **PASS** (0 errors; 5 pre-existing unused-var warnings on untouched lines of `delivery.controller.ts`) | Observed. |
