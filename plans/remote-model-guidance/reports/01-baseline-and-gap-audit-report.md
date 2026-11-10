# Phase 01 — Baseline and Gap Audit Report

|                |                                                                                                                                           |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| **Phase**      | 01 — Baseline and gap audit                                                                                                               |
| **Status**     | Completed (Read-only audit)                                                                                                               |
| **Date**       | 2026-11-10                                                                                                                                |
| **Projects**   | `876-workspace/876-projects` (`feature/remote-model-guidance` at `51b6fa0c`, based on `main` at `a00f0542`)                              |
| **Monorepo**   | `876-workspace/876` (`main` at `d337e13c8`, pinned SDK commit `e4a1e112cf68bc2d89502f0e3e8572e7e454b42e` in `vendor/projects-sdk/`)     |
| **Principle**  | Reuse existing Guidance system. No new table, no new service, no second editor, no second catalog.                                      |

---

## 1. Verified Gap Table (G1–G10)

Every gap identified in `plan.md` §3 was audited against the codebase. All findings are **CONFIRMED** as stated, with file and line evidence below.

| # | Finding | Status | Exact Evidence | Notes & Discoveries |
| - | ------- | ------ | -------------- | ------------------- |
| **G1** | **Mandatory text is not delivered.** `formatModelGuidance` emits only card summary + rules and fetch instruction; never reads `item.enforcement`. | **CONFIRMED** | `apps/api/src/modules/delivery/delivery.context-service.ts` lines 672–692 | `formatModelGuidance` completely ignores `item.enforcement`. Furthermore, `resolvedGuidanceSchema` (`sdk/src/types/guidance.ts` lines 329–351) does not include `bodyMarkdown`, so neither `resolveGuidance` nor `modelGuidanceForExecution` currently has access to the full body text. |
| **G2** | **Failure looks like "no guides".** `modelGuidanceForExecution` returns empty on error, capability off, unresolved model, or tenant error. | **CONFIRMED** | `apps/api/src/modules/guidance/guidance.service.ts` lines 305–363; `delivery.context-service.ts` lines 1138–1140 | Lines 319, 320, 322, 328, and 361 all return `{ model: null, guidance: [] }`. In `delivery.context-service.ts`, `modelGuides?.guidance.length ? ... : ''` silently renders nothing. Callers cannot distinguish between no guides, disabled capability, or catalog lookup failure. |
| **G3** | **Runtime always resolves `channel: 'stable'` and `role: 'worker'`.** Canary cannot be tested via `brief_context`; reviewers/orchestrators get worker guides. | **CONFIRMED** | `apps/api/src/modules/guidance/guidance.service.ts` lines 330–336 | `guidanceResolveInputSchema.parse` in `modelGuidanceForExecution` hardcodes `role: 'worker'` and `channel: 'stable'`. Brief Context executions cannot receive canary instructions, and non-worker roles cannot receive role-differentiated model instructions. |
| **G4** | **No record of what the agent received.** `brief_context` skips exposure writes, preventing audit of delivered revisions. | **CONFIRMED** | `apps/api/src/modules/delivery/delivery.brief-snapshot.ts` lines 161–163; `delivery.context-service.ts` lines 1079–1085 | `recordExposure` is only called in `guidance.service.ts` line 290 inside `resolve()`. `brief-snapshot.ts` explicitly avoids passing `executionId` to prevent premature exposure, and `getBriefContext` never records exposures for delivered model guides. |
| **G5** | **Preview has no model input in the Console client.** | **CONFIRMED** | `/root/projects/876/packages/projects-hosted/src/guidance-admin.ts` lines 30–33; `/root/projects/876/apps/console/src/app/(app)/apps/[slug]/guidance/_components/preview-panel.tsx` lines 35–46 | `GuidancePreviewContext` only picks `'role' \| 'harnessKey' \| 'workIntent' \| 'projectId' \| 'channel'`, omitting `model` and `targets`. The Console preview UI has form fields only for those 5 attributes. |
| **G6** | **Resolve result carries only the single most specific `modelMatch`.** Overlap across selector levels is invisible to admins. | **CONFIRMED** | `sdk/src/guidance/resolver.ts` lines 83–107; `sdk/src/types/guidance.ts` line 335 | `modelGuideMatch` returns only the first hit (`'model'`, `'family'`, or `'developer'`). `resolvedGuidanceSchema.modelMatch` is a single optional enum. An artifact matching both developer and model drops the developer match level. |
| **G7** | **Developer match is exact-string.** Casing mismatch or slug difference silently matches nothing. | **CONFIRMED** | `sdk/src/guidance/resolver.ts` line 103 | `a.modelDevelopers.includes(identity.modelDeveloper)` is an exact case-sensitive check. Console must normalize developer org keys on write (Decision D5). |
| **G8** | **Resolver result does not include the full body.** Preview needs the revision body. | **CONFIRMED** | `sdk/src/types/guidance.ts` lines 329–351; `sdk/src/guidance/resolver.ts` lines 195–215 | `resolvedGuidanceSchema` only returns `card`, digest, enforcement, etc., with `fetchWith: 'guidance_get'`. Preview cannot display the revision markdown without a second fetch. |
| **G9** | **Cross-model delegation correctness is untested.** Orchestrator model must not leak to targets. | **CONFIRMED** | `apps/api/src/modules/guidance/guidance.service.ts` lines 223–266; `guidance.model-guidance.test.ts` lines 231–266 | `guidance.model-guidance.test.ts` only tests `targets` without an active caller execution. No test verifies that an execution running Model A delegating to target Model B isolates guidance without cross-contamination. |
| **G10** | **Gateway ≠ developer is asserted but not pinned by a test.** | **CONFIRMED** | `apps/api/src/modules/ai-catalog/ai-catalog.resolver.ts` lines 97–103; `guidance.model-guidance.test.ts` lines 79–88 | In the AI catalog resolver, `modelDeveloperOrgKey` is taken from `AiModel.developerOrgKey` rather than gateway routes like `openrouter`. However, `guidance.model-guidance.test.ts` mocks `resolveCatalogModel` directly and no test pins that an OpenRouter-routed model receives developer guidance for its native creator. |

---

## 2. Specific Verification Findings (2a–2f)

### 2(a) Derivation of Developer for Gateway-Served Models (OpenRouter-style IDs)
- **Path:** `apps/api/src/modules/guidance/guidance.service.ts` L65–94 (`modelIdentity`) calls `resolveCatalogModel` in `apps/api/src/modules/ai-catalog/ai-catalog.resolver.ts` L24–160 with `{ recordObservation: false }`.
- **Resolution Pipeline:**
  1. Checks reviewed tenant observations (`AiModelObservation`).
  2. Checks provider and harness bindings (`AiProviderModel`, `AiHarnessModel`). For instance, OpenCode running OpenRouter models has seed bindings (`sdk/src/ai-catalog/seed/harness-models.ts` L109–166) mapping `rawModelIdentifier: 'anthropic/claude-sonnet-5-5'` to canonical model `claude-sonnet-5-5`.
  3. Checks alias records (`AiModelAlias`).
  4. Checks canonical model rows (`AiModel`).
- **Developer Attribution:**
  - `AiModel` stores `developerOrgKey` (foreign key to `AiOrganization`, e.g. `'anthropic'`, `'google'`, `'openai'`) and `providerKey` (e.g. `'openrouter'`, `'google'`).
  - `toResolved` maps `row.developerOrgKey` to `modelDeveloperOrgKey`.
  - Therefore, gateway routes (such as OpenRouter) are decoupled from the developer: the developer key is `anthropic`, not `openrouter`.
  - If the identifier is uncataloged/unbound, `resolveCatalogModel` returns `null` for all keys, and `recordObservation: false` prevents polluting the catalog observation table during guidance resolution.

### 2(b) `guidance_resolve` Inputs and MCP Exposure
- **Schema (`sdk/src/types/guidance.ts` L252–277):**
  - Accepts `model: z.string().min(1).max(200).optional()`.
  - Accepts `targets: z.array(z.object({ harness: z.string().optional(), model: z.string().optional() })).max(10).optional()`.
  - Accepts `channel: z.enum(['stable', 'canary']).default('stable')`.
- **API Implementation (`guidance.service.ts` L168–299):**
  - Uses `channel` to query published guidance revisions (`repository.published(input.channel, organizationId)`).
  - Uses `model` as caller identity when no `executionId` is provided.
  - Loops over `targets`, calls `modelIdentity` for each target, resolves target-specific guidance via `targetGuidance(resolveGuidance(...))`, and emits `result.targets` with `MODEL_UNRESOLVED` warning if unknown.
- **MCP Exposure (`mcp/src/guidance-tools.ts` L155–191):**
  - Registers `guidance_resolve` tool using `guidanceResolveInputSchema` and `guidanceResolveResultSchema`.
  - Calls `resolveAssignmentGuidance`, which forwards `channel`, `model`, and `targets`.
  - Formats text response with `targetLines(result.targets)` (L134–147) in addition to card lines and project settings.

### 2(c) `GuidanceExposure` Writers and Key Structure
- **Prisma Schema (`apps/api/prisma/schema/guidance.prisma` L80–92):**
  - Model: `GuidanceExposure`.
  - Columns: `id` (string), `executionId` (string), `revisionId` (string), `event` (string), `boundary` (string), `harnessKey` (string?), `createdAt` (BigInt).
  - Primary / unique: `@@unique([executionId, revisionId, event, boundary])`.
  - Indexes: `@@index([createdAt, harnessKey, event])`.
- **Sole Writer:**
  - `repository.recordExposure(executionId, revisionIds, boundary, harnessKey)` in `apps/api/src/modules/guidance/guidance.repository.ts` L398–416 using `prisma.guidanceExposure.createMany({ skipDuplicates: true })`.
- **Sole Caller:**
  - `guidance.service.ts` L290–298 inside `resolve()` when `input.executionId` is present.
  - Hardcoded `event: 'resolved'`, `boundary: input.boundary`.
  - Neither `modelGuidanceForExecution` nor `getBriefContext` writes exposures.

### 2(d) Optimistic Concurrency on Draft and Release
- **Drafting (`guidance.repository.ts` L254–312):**
  - Serialized via `tx.$queryRawSELECT id FROM guidance_artifacts WHERE id = ${guidanceId} FOR UPDATE`.
  - Does **not** take an expected revision from the caller; queries the highest revision for `guidanceId` and increments monotonically: `revision: (previous?.revision ?? 0) + 1`.
- **Releases / Transitions (`guidance.repository.ts` L314–386):**
  - Serialized via row-level lock `FOR UPDATE`.
  - Accepts `expectedRevisionId: string | null`.
  - Determines current active pointer: `canaryRevisionId` for `publish-canary`, `stableRevisionId` for `promote-stable`, `rollback`, `retire`.
  - Conflict check: if `current !== expectedRevisionId`, fails immediately with `{ error: 'conflict' }`.
  - Idempotency / replay: if `current === revisionId && expectedRevisionId === revisionId`, succeeds with `{ replayed: true }` without bumping version or duplicating audit.
  - State checks: `promote-stable` enforces `a.canaryRevisionId === revisionId` (`canary-required`); `rollback` enforces that `revisionId` was previously published (`not-released`); `retire` checks `a.protected`.
  - Version bump: calls `bumpVersion(tx, row.organizationId, at)` on `GuidanceVersion`.

### 2(e) Audit Event Content for Lifecycle Transitions
- **Audit Table (`apps/api/prisma/schema/guidance.prisma` L54–69):**
  - Model: `GuidanceAudit`.
  - Fields: `id`, `guidanceId`, `revisionId` (null for `retire` or `created`), `action`, `actorId`, `serviceAppId`, `operatorId`, `operatorName`, `createdAt`.
- **Audit Writers:**
  - On `create`: `action: 'created'`, `revisionId: null`.
  - On `draft`: `action: 'drafted'`, `revisionId: row.id`.
  - On `release`: `action` is one of `'publish-canary' | 'promote-stable' | 'rollback' | 'retire'`, `revisionId: revisionId`.
  - Actor mapping (`guidance.repository.ts` L27–32): extracts verified human `operatorId` and `operatorName` alongside `serviceAppId`.

### 2(f) Permission Checks and the `modelGuidance` Capability Gate
- **Operator Permissions (`apps/api/src/modules/guidance/guidance.controller.ts` L76–110, L121–169):**
  - `authorizeGuidanceRead`: requires service scope `guidance.read` or `projects.platform.manage`, and verified operator permission `guidance.read`.
  - `authorizeGuidance` for writes:
    - `POST /guidance-admin` and `POST /guidance-admin/:slug/revisions`: requires service scope `guidance.draft` AND operator permission `guidance.draft`.
    - `POST /guidance-admin/:slug/releases`: requires service scope `guidance.publish` AND operator permission `guidance.publish`.
    - An unverified write (no human operator claim) is rejected with `projects/forbidden`.
- **`modelGuidance` Capability Gate (`apps/api/src/modules/guidance/guidance.service.ts` L56–63):**
  - Checked via `(await providers.runtimeFeatures.getCapabilities(organizationId)).modelGuidance`. Provider failure counts as `false`.
  - On `create`: returns `projects/capability-unavailable` for `kind: 'model-guide'` if disabled.
  - On `draft`: returns `projects/capability-unavailable` for `kind: 'model-guide'` if disabled; requires at least one of `modelDevelopers`, `modelFamilies`, `models` if enabled.
  - On `resolve`: if disabled, `modelIdentity` returns nulls and `resolveGuidance` drops all `model-guide` artifacts.
  - On `modelGuidanceForExecution`: returns `{ model: null, guidance: [] }` if disabled.

---

## 3. AI Catalog Read Surface for Console

### Existing Surface
- **API Endpoints (`apps/api/src/modules/ai-catalog/ai-catalog.routes.ts` L31–65):**
  - `GET /v1/organizations/:organizationId/delivery/ai-catalog/models` (`listModels`)
  - `GET /v1/organizations/:organizationId/delivery/ai-catalog/organizations` (`listOrganizations`)
  - `GET /v1/organizations/:organizationId/delivery/ai-catalog/harnesses` (`listHarnesses`)
  - `GET /v1/organizations/:organizationId/delivery/ai-catalog/harness-models` (`listHarnessModels`)
- **SDK Resources (`sdk/src/resources/delivery.ts` L2387–2462):**
  - `client.delivery.aiCatalog.models(organizationId, query)`
  - `client.delivery.aiCatalog.organizations(organizationId, query)`
  - `client.delivery.aiCatalog.harnesses(organizationId, query)`
  - `client.delivery.aiCatalog.harnessModels(organizationId, query)`
  - Fully typed with Zod response schemas (`aiModelListSchema`, `aiOrganizationListSchema`, etc.).

### Current Gaps in Console Access
1. `packages/projects-hosted/src/guidance-admin.ts` does not wrap or expose `client.delivery.aiCatalog`.
2. `apps/api/src/http/internal-auth.ts` L170–182 requires `projects.platform.manage` for `/delivery/*` routes when using `requireInternalKey`. A Console operator credential with only `guidance.read` / `guidance.draft` would be denied unless granted read access.

### Minimum Read-Only Addition (Phase 03 & 04)
- **Projects Repo (`apps/api`):** Allow `guidance.read` on `GET /delivery/ai-catalog/models` and `GET /delivery/ai-catalog/organizations` (or use `requireOperatorReadOrInternal`).
- **Hosted Package (`packages/projects-hosted/src/guidance-admin.ts`):** Expose read helpers on `GuidanceAdminClient`:
  - `catalogModels: () => client.delivery.aiCatalog.models(organizationId)`
  - `catalogOrganizations: () => client.delivery.aiCatalog.organizations(organizationId)`
- **Architectural Principle Preserved:** Reuses the existing AI Catalog routes and SDK resource. **No new table, no second catalog, no duplicate service.**

---

## 4. SDK Contract Diff Verdict

- **Monorepo Pinned SDK Commit:** `e4a1e112cf68bc2d89502f0e3e8572e7e454b42e` (recorded in `/root/projects/876/vendor/projects-sdk/provenance.json`).
- **Diff against `main` (`a00f0542`):**
  ```bash
  git diff e4a1e112..main -- sdk/src/types/guidance.ts sdk/src/guidance/
  ```
  **Output: Empty.**
- **Verdict:** The guidance types and resolver in the monorepo's pinned SDK are bit-for-bit identical to Community `main`.
- **Implication for Later Phases:**
  - Phase 03 will modify `sdk/src/types/guidance.ts` (adding `matchedBy: ('developer' | 'family' | 'model')[]` to `resolvedGuidanceSchema` and supporting preview body access).
  - Because Phase 03 introduces a contract change, the monorepo SDK pin **must** be updated in Phase 04 before implementing Console targeting and preview.

---

## 5. Proposed Edit List per Later Phase

### Phase 02 — Runtime Delivery Assurance (`876-projects`)
- `apps/api/src/modules/guidance/guidance.service.ts`:
  - Enhance `modelGuidanceForExecution` to return delivery status:
    `{ status: 'delivered' | 'none' | 'unresolved' | 'disabled' | 'failed', model: string | null, guidance: ... }`.
  - Include revision body or structured retrieval data for mandatory guides.
- `apps/api/src/modules/delivery/delivery.context-service.ts`:
  - In `formatModelGuidance`: inspect `item.enforcement`.
  - Inline mandatory guidance full markdown up to budget `MODEL_GUIDANCE_INLINE_CHARS` (default 6,000 chars, env-configurable).
  - Overflow handling: emit `REQUIRED — read before starting: guidance_get("<slug>")` line and payload warning `MODEL_GUIDANCE_OVERFLOW`.
  - In `getBriefContext`: record `GuidanceExposure` for delivered revisions when `executionId` is provided.
  - Surface one-line notice in Brief Context when status is not `delivered` or `none`.
- Tests:
  - `guidance.model-guidance.test.ts`: test orchestrator-to-worker target isolation (G9), test gateway ≠ developer (G10), test delivery status return.
  - `delivery.context-service.test.ts`: test mandatory inlining, overflow budget, exposure recording, status notices.

### Phase 03 — Resolve Contract for Preview (`876-projects`)
- `sdk/src/types/guidance.ts`:
  - Add `matchedBy: z.array(z.enum(['developer', 'family', 'model']))` to `resolvedGuidanceSchema`.
  - Add optional `bodyMarkdown?: string` to preview items or resolved output for preview mode.
- `sdk/src/guidance/resolver.ts`:
  - Update `modelGuideMatch` / resolver to record all selector levels that matched (`matchedBy`), while keeping `modelMatch` as the primary precedence order.
- `apps/api/src/modules/guidance/guidance.service.ts`:
  - Pass through `matchedBy` and revision body for preview mode.
  - Allow `guidance.read` access to AI catalog read endpoints.
- Rebuild SDK (`pnpm build`).

### Phase 04 — Console Model Targeting (`876` Monorepo)
- Advance pinned SDK commit in `projects/pin.json` and refresh `vendor/projects-sdk/`.
- `packages/projects-hosted/src/guidance-admin.ts`:
  - Expose catalog models and organizations on `GuidanceAdminClient`.
- `apps/console/src/features/apps/guidance/`:
  - Update `guidance-model.ts` to normalize developer keys to lowercase on save (Decision D5).
- `apps/console/src/app/(app)/apps/[slug]/guidance/_components/`:
  - Replace free-text inputs with catalog-backed selectors (developer, family with `*`, specific model).

### Phase 05 — Console Model Preview (`876` Monorepo)
- `packages/projects-hosted/src/guidance-admin.ts`:
  - Add `model` and `targets` to `GuidancePreviewContext`.
- `apps/console/src/app/(app)/apps/[slug]/guidance/_components/preview-panel.tsx`:
  - Add model selector, channel selector (stable/canary), and candidate worker targets.
  - Display `matchedBy` levels and highlight multi-selector overlap.
  - Bound multi-model preview to max 8 models with partial failure support.

### Phase 06 — Publication & Refresh E2E (`both`)
- Test full lifecycle: Draft -> Canary publish -> Stable promote -> Rollback -> Retire.
- Verify refresh boundaries and version bumping across processes.

### Phase 07 — Tests and Docs (`both`)
- Satisfy acceptance matrix (§6 in `plan.md`).
- Document Server Guidance model targeting, delivery budget, and authority rules.

---

## 6. Verification and Checks Executed

| Command | Result | Status | Notes |
| ------- | ------ | ------ | ----- |
| `git status; git branch` | Clean branch `feature/remote-model-guidance` | **OBSERVED** | Confirmed branch and clean working copy |
| `git diff e4a1e112..main -- sdk/src/types/guidance.ts sdk/src/guidance/` | No diffs | **OBSERVED** | Pinned SDK matches Community `main` |
| `pnpm --filter @876/projects-api exec vitest run src/modules/guidance/guidance.model-guidance.test.ts` | 12 passed in 2.37s | **OBSERVED** | Baseline service tests passing |
| `pnpm --filter @876/projects exec vitest run src/guidance/resolver.test.ts` | 31 passed in 525ms | **OBSERVED** | Baseline SDK resolver tests passing |
| `pnpm --filter @876/projects-mcp exec vitest run src/guidance-tools.test.ts` | 11 passed in 6.59s | **OBSERVED** | Baseline MCP tool tests passing |
| `nc -z 127.0.0.1 55438` | Port 55438 open | **OBSERVED** | Loopback container `876-projects-issues-test-postgres` active |
| `pnpm test:api:delivery-db` | Started 18 DB integration test suites | **OBSERVED** | DB test harness is functional; killed after confirming connectivity per read-only phase scope |
| Full-repo `tsc --noEmit` | OOM risk | **NOT RUN** | Forbidden by shared rule 9 |
| Next.js build (`next build`) | Out of scope | **NOT RUN** | Forbidden by shared rule 9 |
