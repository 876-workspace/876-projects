# Phase 06 — Publication and Refresh End-to-End Report

|                |                                                                                                                                           |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| **Phase**      | 06 — Publication and refresh end to end                                                                                                   |
| **Status**     | Completed (Uncommitted per instructions)                                                                                                  |
| **Date**       | 2026-11-10                                                                                                                                |
| **Projects**   | `876-workspace/876-projects` (`feature/remote-model-guidance` at `9f7821855374b934882768531b2779f9ad395be5`)                             |
| **Test Suite** | `apps/api/src/modules/delivery/__tests__/delivery.publication-refresh.integration.test.ts` (`delivery-db` suite, loopback Postgres 55438)   |
| **Principle**  | Extend existing Guidance system without second table, service, or preference system; no production code changed.                          |

---

## 1. Executive Summary

Phase 06 establishes automated end-to-end integration verification for the entire model guidance publication, delivery, rollback, and refresh lifecycle (scenario steps 1–9) against the isolated Postgres delivery database.

All 10 integration tests in `apps/api/src/modules/delivery/__tests__/delivery.publication-refresh.integration.test.ts` passed cleanly:
- **Steps 1–5 (Lifecycle & Delivery Parity):** Proved that a remote model guide targeting `developer: google` transitions through draft → canary → stable → r2 draft → r2 stable → rollback to r1 → retire.
  - At draft: no guide is delivered in stable resolve or `brief_context`; draft revision is unreachable via runtime retrieval.
  - At canary: previewable on canary channel with `modelMatch: 'developer'`; completely absent from stable resolve and stable `brief_context`.
  - At stable: Gemini execution (`modelKey: 'gemini-3.8-flash'`) receives r1 instructions inlined into `brief_context` with exposure row recorded; Claude execution (`modelKey: 'claude-opus-5-5'`) receives no Google guide and records no exposure.
  - At r2 draft: r1 remains live until r2 is published. Once r2 is promoted to stable, the next `brief_context` boundary immediately delivers r2 text, and exposure ledger records r1 then r2 in chronological sequence.
  - At rollback to r1: subsequent resolutions and `brief_context` boundaries immediately revert to r1 text.
  - At retire: artifact status transitions to `retired`; subsequent resolutions and `brief_context` boundaries deliver no guide.
- **Step 6 (Optimistic Concurrency & Stale Version Rejection):** Attempting a release with a stale `expectedRevisionId` pointer is rejected with `{ error: 'conflict' }` at the repository layer, `{ code: 'projects/guidance-release-invalid', details: { reason: 'conflict' } }` at the service layer, and HTTP 409 Conflict at the API level.
- **Step 7 (Audit History):** Stamped audit records verified for every lifecycle transition (`created`, `drafted` r1, `publish-canary` r1, `promote-stable` r1, `drafted` r2, `publish-canary` r2, `promote-stable` r2, `rollback` r1, `retire` null). Every entry verifies verified human operator `operatorId: 'user_authorized_op'`, `operatorName: 'Authorized Operator'`, and calling service `serviceAppId: 'app_test_console'`. Rejected conflict operations produce no false audit records.
- **Step 8 (Authorization Enforcement):** Operators lacking `guidance.draft` or `guidance.publish` permissions are strictly denied at the API boundary with HTTP 403 Forbidden (`projects/forbidden`). Unauthenticated requests are rejected with HTTP 401 Unauthorized.
- **Step 9 (Fault Tolerance & Safe Degradation):** When an API/SDK resolution failure occurs (e.g. nonexistent execution or service exception), `modelGuidanceForExecution` catches the failure, logs the error, and returns `{ model: null, guidance: [], status: 'failed' }`. `brief_context` renders an explicit notice (`Model guidance unavailable (failed); call guidance_resolve with your model if guidance is required.`), leaks no guidance instructions, grants no unauthorized access, and records zero exposures.
- **Production Code Status:** Zero production code modifications were made. No bugs were identified in existing production services or schemas.

---

## 2. Cache Invalidation Mechanism & TTL

As required by `briefs/06-publication-refresh-e2e.md`, the cache and version invalidation architecture was analyzed and verified:

### 2.1 Database & Counter Advancement
- The database maintains a monotonic integer version in `GuidanceVersion` table (`apps/api/prisma/schema/guidance.prisma` L72–78), keyed by scope (`organization:<orgId>` or `system`).
- Every guidance release action (`publish-canary`, `promote-stable`, `rollback`, `retire`) and preference write transactionally invokes `bumpVersion(tx, organizationId, at)` (`guidance.repository.ts` L401).
- No-op replays (e.g. requesting the already live pointer with expected revision equal to current) and rejected conflicts do **not** increment the counter.

### 2.2 HTTP Cache-Control & Polling TTL
- The Projects API exposes `GET /v1/organizations/:organizationId/guidance/version?channel=stable|canary` (`guidance.routes.ts` L14, `guidance.controller.ts` L134–141).
- The response sets the HTTP header:
  ```http
  Cache-Control: private, max-age=5
  ```
- **HTTP Cache TTL is 5 seconds**: intermediate caches and proxies will invalidate cached version headers within 5 seconds of counter advancement.

### 2.3 Boundary Invalidation Without Redeploy
- **Brief Context / Execution Boundaries (`delivery.context-service.ts`):**
  - When an agent execution starts or resumes, `getBriefContext` invokes `modelGuidanceForExecution`, querying published revisions directly from the primary database (`repository.published('stable', organizationId)`).
  - Consequently, newly published, rolled back, or retired guidance is delivered at the very next execution boundary with **0 seconds latency** and **no application redeployment**.
- **Live MCP Tool Sessions (`mcp/src/live-guidance.ts`):**
  - Running MCP daemons check `GET /v1/organizations/:id/guidance/version` on tool calls at throttled intervals (`CHECK_INTERVAL_MS = 60_000`, 60 seconds; no background timers when idle).
  - When `fresh.version !== cachedVersion`, MCP immediately calls `clearGuidanceCaches()`, evicting cached resolutions and bodies.
  - An update notice is appended once per change to the next tool result: `Guidance updated: <slugs>. Call guidance_get(<slug>) to read.`
- **Mid-Turn Invariant:**
  - Running agent turns are **never** mutated or interrupted mid-turn. In-flight tool calls finish with their current context.

---

## 3. Detailed Observed Results (Scenario Steps 1–9)

| Step | Action & Assertion | Observed Result | Evidence |
| ---- | ------------------ | --------------- | -------- |
| **1** | Create guide targeting `developer: google`; save draft. Verify stable resolve & `brief_context` for Gemini execution have no guide; 0 exposures; runtime draft retrieval rejected. | **OBSERVED: PASS** | `stable1.required` is empty; `ctx1.data.markdown` lacks guide text; `ctx1.data.modelGuidance` is undefined; `guidanceExposure` count is 0; `guidanceService.retrieve(..., { revision: 1 })` returns `projects/guidance-not-found`. |
| **2** | Publish canary r1. Verify canary resolve / preview returns r1 with `modelMatch: 'developer'`; stable resolve returns none; Gemini `brief_context` returns none; 0 exposures; published version incremented by 1; `retrieveRevision(r1Id)` succeeds for preview. | **OBSERVED: PASS** | `canaryGuide.revisionId` = r1Id; `canaryGuide.modelMatch` = `'developer'`; non-matching Claude canary resolve returns none; `stable2.required` is empty; `ctx2.data.markdown` lacks guide text; `guidanceExposure` count is 0; version bumped from N to N+1; `retrieveRevision` returns markdown body. |
| **3** | Publish stable r1. Verify Gemini `brief_context` contains r1 text inlined under `## Required instructions for your model (gemini-3.8-flash)`; Claude `brief_context` does not receive Google guide; Gemini records 1 `guidanceExposure` row (`revisionId: r1Id`, `boundary: 'brief_context'`); Claude records 0 exposures. | **OBSERVED: PASS** | `ctx3Gemini.data.markdown` contains section header and full body `# Google Instructions R1`; `ctx3Claude.data.markdown` contains neither slug nor body; `guidanceExposure` has 1 row for Gemini and 0 rows for Claude. |
| **4** | Draft r2: verify still r1 live in stable resolve and Gemini `brief_context`. Publish r2 (canary then promote-stable): verify next `brief_context` immediately shows r2 text; `guidanceExposure` lists r1 then r2 in chronological delivery order. | **OBSERVED: PASS** | Before publish: `ctx4Before` has `### <slug>@r1` and lacks r2. After publish: `ctx4After` has `### <slug>@r2` with updated body; `guidanceExposure.findMany` returns 2 rows: `[r1Id, r2Id]`. |
| **5** | Roll back to r1: verify next stable resolve and Gemini `brief_context` return r1 text. Retire guide: verify next stable resolve and Gemini `brief_context` exclude the guide completely. | **OBSERVED: PASS** | Rollback: `ctx5.data.markdown` contains r1 and not r2. Retire: `stableRetire.required` has 0 matches; `ctxRetire.data.markdown` does not contain the guide; `ctxRetire.data.modelGuidance` is undefined. |
| **6** | Concurrent editors: second release save with stale `expectedRevisionId` is rejected. | **OBSERVED: PASS** | Repository returns `{ error: 'conflict' }`; service returns `{ code: 'projects/guidance-release-invalid', details: { reason: 'conflict' } }`; HTTP API `POST .../releases` returns 409 Conflict. |
| **7** | Audit history: verify operator, revision and action for each step. | **OBSERVED: PASS** | `guidanceRepository.audit(artifactId)` contains `'created'`, `'drafted'` (r1, r2), `'publish-canary'` (r1, r2), `'promote-stable'` (r1, r2), `'rollback'` (r1), `'retire'` (null); every row verified with `operatorId: 'user_authorized_op'` and `serviceAppId: 'app_test_console'`. |
| **8** | Denied operator cannot draft or publish at API level. | **OBSERVED: PASS** | `POST .../revisions` with `denied-operator-token` returns HTTP 403 `projects/forbidden`; `POST .../releases` with `denied-operator-token` returns HTTP 403 `projects/forbidden`; unauthenticated request returns HTTP 401 Unauthorized. |
| **9** | API/SDK failure during resolve shows `failed` status, grants no extra access. | **OBSERVED: PASS** | `modelGuidanceForExecution` returns `{ model: null, guidance: [], status: 'failed' }`; `brief_context` includes `Model guidance unavailable (failed); call guidance_resolve with your model if guidance is required.`; `modelGuidance` is undefined; 0 exposures recorded. |
| **10** | Cache & version polling: `GET /guidance/version` returns 200, `Cache-Control: private, max-age=5`, and monotonic version counter matching database state. | **OBSERVED: PASS** | HTTP 200; `res.headers['cache-control']` is `'private, max-age=5'`; payload returns `{ object: 'guidance-version', channel: 'stable', version: N }`. |

---

## 4. Verification Commands & Execution Logs

### 4.1 Automated DB Integration Test
**Command:**
```bash
pnpm --filter @876/projects-api exec vitest run src/modules/delivery/__tests__/delivery.publication-refresh.integration.test.ts --config vitest.delivery-db.config.ts
```
**Result:** **OBSERVED: PASS**
```
 RUN  v4.1.11 /root/projects/876-projects/apps/api

 ✓ src/modules/delivery/__tests__/delivery.publication-refresh.integration.test.ts (10 tests) 2921ms
   ✓ Phase 06: publication and refresh end to end integration (10)
     ✓ Step 1: Create model guide targeting developer: google; save draft → stable resolve and brief_context for Gemini execution have no guide 273ms
     ✓ Step 2: Publish canary → canary resolve/preview: guide at r1; stable: none; brief_context (stable): none 171ms
     ✓ Step 3: Publish stable → Gemini brief_context contains r1 text (mandatory inline); Claude brief_context does not 235ms
     ✓ Step 4: Edit → r2 draft: still r1 live. Publish r2 → next brief_context shows r2; exposure rows list r1 then r2 249ms
     ✓ Step 5: Roll back to r1 → next resolution r1. Retire → no resolution 218ms
     ✓ Step 6: Concurrent editors: second save with stale version is rejected 54ms
     ✓ Step 7: Audit history shows operator, revision and action for each step 4ms
     ✓ Step 8: Denied operator cannot draft/publish (API-level) 13ms
     ✓ Step 9: API/SDK failure during resolve shows failed status, grants no extra access 71ms
     ✓ Cache and version invalidation: GET /guidance/version sets 5s TTL and increments monotonically on releases 9ms

 Test Files  1 passed (1)
      Tests  10 passed (10)
   Duration  14.45s
```

### 4.2 Adjacent Phase 02 Integration Test
**Command:**
```bash
pnpm --filter @876/projects-api exec vitest run src/modules/delivery/__tests__/delivery.model-guidance.integration.test.ts --config vitest.delivery-db.config.ts
```
**Result:** **OBSERVED: PASS** (3 passed in 11.24s)

### 4.3 Adjacent Guidance Integration & Permissions Tests
**Command:**
```bash
pnpm --filter @876/projects-api exec vitest run src/modules/guidance/guidance.integration.test.ts --config vitest.delivery-db.config.ts
```
**Result:** **OBSERVED: PASS** (11 passed in 13.01s)

**Command:**
```bash
pnpm --filter @876/projects-api exec vitest run src/modules/guidance/guidance.model-guidance.test.ts src/modules/guidance/guidance.permissions.test.ts
```
**Result:** **OBSERVED: PASS** (28 passed in 12.70s)

---

## 5. Files Changed

| File | Status | Description |
| ---- | ------ | ----------- |
| `apps/api/src/modules/delivery/__tests__/delivery.publication-refresh.integration.test.ts` | Added | Automated DB integration test covering scenario steps 1–9 and cache/version invalidation |
| `apps/api/vitest.delivery-db.config.ts` | Modified | Registered new test file in `delivery-db` vitest configuration |
| `plans/remote-model-guidance/reports/06-publication-refresh-e2e-report.md` | Added | Phase 06 report with observed results and cache invalidation analysis |

**Out-of-scope edits:** None. No production code modified. No commits or pushes performed.
