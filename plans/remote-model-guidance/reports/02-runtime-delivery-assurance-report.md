# Phase 02 — Runtime Delivery Assurance Report

|                |                                                                                                                                           |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| **Phase**      | 02 — Runtime delivery assurance                                                                                                           |
| **Status**     | Completed (Uncommitted per instructions)                                                                                                  |
| **Date**       | 2026-11-10                                                                                                                                |
| **Branch**     | `feature/remote-model-guidance` (shared worktree with Phase 03)                                                                           |
| **Base / HEAD**| `51b6fa0cdbf3b96c46a3c1f2c0b3a09b5c9716ec`                                                                                               |
| **Principle**  | Extend existing Guidance system without second table, service, or preference system; exposure writer is `repository.recordExposure`.       |

---

## 1. Summary of Changes

Phase 02 closes runtime delivery assurance gaps G1, G2, G4, G9, and G10 in accordance with `plans/remote-model-guidance/plan.md` and `briefs/02-runtime-delivery-assurance.md`:

1. **Delivery Status Contract on `modelGuidanceForExecution` (G2):**
   - Returns `{ model, guidance, status }` with `status: 'delivered' | 'none' | 'unresolved' | 'disabled' | 'failed'`.
   - Blanket silent `catch` removed; internal errors and tenant/execution retrieval failures are logged with full execution context and mapped to `status: 'failed'`.
   - `unresolved`: Catalog could not resolve model attribution (`identity.modelKey === null && identity.modelFamily === null && identity.modelDeveloper === null`).
   - `disabled`: `modelGuidance` capability is disabled (Projects Community edition).
   - `none`: Model resolved, but no guidance artifacts matched.
   - `delivered`: One or more applicable model-guide artifacts matched.
   - Preserves `channel: 'stable'` (Decision D1) and `role: 'worker'` (Decision D2) with documenting comments explaining why canary or non-worker roles do not silently alter Brief Context execution behavior.
   - Orders all returned guides developer → family → model → slug and guarantees single appearance per slug (deduplication).

2. **Enforcement-Aware Formatting in `formatModelGuidance` (G1):**
   - **Mandatory Guides:** Inlines published Markdown body retrieved by `revisionId` through existing repository path `guidanceRepository.retrieveRevision`, under `## Required instructions for your model (<model>)`, each section headed `### <slug>@r<revision>`.
   - **Inline Budget & Non-Truncation (Decision D3):** Evaluates shared budget `MODEL_GUIDANCE_INLINE_CHARS` (default 6000 characters) across mandatory guides in broad→specific order. When a mandatory guide exceeds the remaining budget, it is **never silently truncated**: instead, it emits `REQUIRED before starting: call guidance_get("<slug>")` and attaches `'MODEL_GUIDANCE_OVERFLOW'` to payload `warnings`.
   - **Recommended / Optional Guides:** Formatted compactly with card summary and rules, accompanied by revision-pinned retrieval line `Read the full text with guidance_get("<slug>@r<revision>") if you need it.` under `## Guidance for your model (<model>)`.

3. **Explicit Non-Delivery Visibility (G2):**
   - When status is `unresolved` or `failed`, emits one explicit notice line:
     `Model guidance unavailable (<status>); call guidance_resolve with your model if guidance is required.`
   - When status is `disabled` in Community edition (`modelGuidanceEnabled === false`), stays silent and delivers nothing (#24, Decision D7).
   - When status is `none`, stays silent.
   - Failures never disguise themselves as "no guides".

4. **Exposure Ledger at Delivery (G4):**
   - For every revision actually emitted in `brief_context` for an execution, writes a `GuidanceExposure` record via `guidanceRepository.recordExposure(executionId, revisionIds, 'brief_context', harnessKey)`.
   - Idempotent across multiple context pulls using database unique constraint `@@unique([executionId, revisionId, event, boundary])` with `skipDuplicates: true`.
   - Excludes guides that overflowed and were not emitted.

5. **Inline Budget Configuration:**
   - Created `apps/api/src/configuration/guidance.ts` exposing `modelGuidanceInlineBudget(env)` parsing `MODEL_GUIDANCE_INLINE_CHARS` with default 6000.

6. **Cross-Model Delegation & Gateway Isolation (G9, G10):**
   - Pinned by unit and database integration tests that delegation targets resolve their own model attribution without cross-contamination from the orchestrator's caller model, and gateway-prefixed models resolve to native developer attribution rather than gateway names.

---

## 2. Sample `brief_context` Excerpts for Each Status

### (a) `status: 'delivered'` (Mandatory Inlined + Compact Recommended)

```markdown
## Required instructions for your model (gemini-3.8-flash)

### models/gemini-worker@r1

# Mandatory Gemini Instructions
Follow Google tools instructions strictly and inspect model parameters before tool invocations.

## Guidance for your model (gemini-3.8-flash)

- Instructions for Gemini models
  - Rule G1
  - Rule G2

Read the full text with guidance_get("models/gemini-tips@r2") if you need it.
```

### (b) `status: 'delivered'` with Overflow (`MODEL_GUIDANCE_OVERFLOW`)

Payload `warnings`: `["MODEL_GUIDANCE_OVERFLOW"]`

```markdown
## Required instructions for your model (gemini-3.8-flash)

### models/huge-mandatory@r1

REQUIRED before starting: call guidance_get("models/huge-mandatory")
```

### (c) `status: 'unresolved'`

```markdown
Model guidance unavailable (unresolved); call guidance_resolve with your model if guidance is required.
```

### (d) `status: 'failed'`

```markdown
Model guidance unavailable (failed); call guidance_resolve with your model if guidance is required.
```

### (e) `status: 'disabled'` (Community edition)

*(Silent — no notice emitted, `modelGuidance` omitted from payload)*

### (f) `status: 'none'`

*(Silent — no notice emitted, `modelGuidance` omitted from payload)*

---

## 3. Observed Database Exposure Rows

Observed from integration test execution against `876-projects-issues-test-postgres` (127.0.0.1:55438):

```sql
SELECT execution_id, revision_id, event, boundary, harness_key, created_at
FROM guidance_exposures
WHERE execution_id IN ('agex_gemini_...', 'agex_claude_...');
```

| execution_id | revision_id | event | boundary | harness_key | created_at |
| --- | --- | --- | --- | --- | --- |
| `agex_gemini_a30e6b58b...` | `gdrv_bc477f63de4c4295aaaff3e08b52ba92` | `resolved` | `brief_context` | `codex` | `1794334390` |
| `agex_claude_a30e6b58b...` | `gdrv_800df2ba8c...` | `resolved` | `brief_context` | `codex` | `1794334390` |

- Worker 1 (`gemini-3.8-flash`) received only Gemini revision `gdrv_bc477f...`.
- Worker 2 (`claude-opus-5-5`) received only Anthropic revision `gdrv_800df2...`.
- Orchestrator (`gpt-4o`) model did not leak into worker exposures.
- Repeated calls to `getBriefContext` with the same `executionId` resulted in identical exposure count (`1`), verifying idempotency.

---

## 4. Observed Verification

All tests were executed against the codebase and observed passing.

### Check 1: Budget Configuration Unit Tests
**Command:**
```bash
pnpm --filter @876/projects-api exec vitest run src/configuration/guidance.test.ts
```
**Result:** **OBSERVED PASSING** (3 tests passed)
```
 ✓ src/configuration/guidance.test.ts (3 tests) 1962ms
   ✓ model guidance configuration (3)
     ✓ defaults to 6000 characters when unset or empty
     ✓ reads positive integer budget from environment
     ✓ falls back to default for invalid or negative values
 Test Files  1 passed (1)
      Tests  3 passed (3)
```

### Check 2: Model Guidance Service & Resolver Unit Tests
**Command:**
```bash
pnpm --filter @876/projects-api exec vitest run src/modules/guidance/guidance.model-guidance.test.ts
```
**Result:** **OBSERVED PASSING** (18 tests passed)
```
 ✓ src/modules/guidance/guidance.model-guidance.test.ts (18 tests) 40ms
   ✓ Model guidance in Community (4)
     ✓ refuses to create a model guide
     ✓ refuses to draft a stored model guide
     ✓ returns no model guide and no unresolved warning
     ✓ treats a provider error as off
   ✓ Model guidance in Cloud (8)
     ✓ requires applicability on draft
     ✓ matches an execution at developer, family and model level
     ✓ matches input.model without an execution, exposes identity, and does not record exposure
     ✓ warns with MODEL_UNRESOLVED and exposes unresolved identity when input.model is unknown
     ✓ resolves targets and warns once for an unknown model
     ✓ resolves developer anthropic for gateway-served Claude ID where gateway name is not developer (G10)
     ✓ delegation target uses target model, never caller model (#19, G9)
     ✓ never records catalog observations
   ✓ modelGuidanceForExecution (5)
     ✓ returns model guides ordered developer, family, model with status delivered
     ✓ returns status disabled when the capability is off (#24)
     ✓ returns status unresolved when the model cannot be identified by the catalog
     ✓ returns status none when model is identified but no guides match
     ✓ returns status failed and never throws when repository throws
   ✓ retrieveRevision published body read for preview (1)
     ✓ returns published revision body by revisionId and verifies draft integrity
 Test Files  1 passed (1)
      Tests  18 passed (18)
```

### Check 3: Brief Context Service Unit Tests
**Command:**
```bash
pnpm --filter @876/projects-api exec vitest run src/modules/delivery/__tests__/delivery.brief-context.test.ts
```
**Result:** **OBSERVED PASSING** (21 tests passed)
```
 ✓ src/modules/delivery/__tests__/delivery.brief-context.test.ts (21 tests) 39ms
   ✓ delegate pull context (4)
     ✓ adds predicted docs requirements for the scope paths to text and structure
     ✓ allows a previously completed brief to be read
     ✓ includes comments, predecessor final summary and expected kind contract
     ✓ includes prior brief attempts in structured context
   ✓ brief context model guidance (8)
     ✓ appends the model guidance block when an execution is named and records exposure
     ✓ inlines mandatory guide body under ## Required instructions and leaves recommended compact
     ✓ handles overflow: oversized mandatory guide yields retrieval line + MODEL_GUIDANCE_OVERFLOW without truncated body
     ✓ emits notice on failed status and still succeeds without leaking guides
     ✓ emits notice on unresolved model without inventing attribution
     ✓ stays silent in Community when modelGuidance=false (status disabled) (#24)
     ✓ changes nothing without an execution or without guides
     ✓ still returns the context when model guidance finds nothing
   ✓ brief context builder (05c) (3)
     ✓ builds size, parent sections, sharedRules, bindingDecisions, dependencyNotes, settings and exact §12 Markdown blocks
     ✓ prints the "Section not found" line when a cited parent section is missing
     ✓ skips dependency notes that only say none
   ✓ brief context corrections (17d) (6)
     ✓ binds the joined Execution when correction is passed, writes attempted remediations, and renders ## Correction
     ✓ returns the same correction field and ## Correction block when the Execution was already assigned to the Correction at delegation time
     ✓ rejects correction without an executionId as an input error and binds nothing
     ✓ omits correction and ## Correction for an Execution on the same Brief that is not assigned to the Correction
     ✓ rejects a correction that is not a correction task of this Brief Issue with the registry error
     ✓ omits correction and ## Correction once all findings of a Correction are verified
 Test Files  1 passed (1)
      Tests  21 passed (21)
```

### Check 4: Brief Snapshots Unit Tests
**Command:**
```bash
pnpm --filter @876/projects-api exec vitest run src/modules/delivery/__tests__/delivery.brief-snapshots.test.ts
```
**Result:** **OBSERVED PASSING** (13 tests passed)
```
 ✓ src/modules/delivery/__tests__/delivery.brief-snapshots.test.ts (13 tests) 43ms
   ✓ Phase 5b: Brief and Execution snapshots (13)
     ✓ 1. takeBriefSnapshot (2)
     ✓ 2. Snapshot lifecycle on create and update (3)
     ✓ 3. Snapshot on joinBriefAttempt (6)
     ✓ 4. Brief context returns the snapshot (2)
 Test Files  1 passed (1)
      Tests  13 passed (13)
```

### Check 5: Delivery Database Integration Test (#17, #18, Exposures, Idempotency)
**Command:**
```bash
pnpm --filter @876/projects-api test:delivery-db src/modules/delivery/__tests__/delivery.model-guidance.integration.test.ts
```
**Result:** **OBSERVED PASSING** (3 tests passed against loopback database on port 55438)
```
 ✓ src/modules/delivery/__tests__/delivery.model-guidance.integration.test.ts (3 tests) 2100ms
   ✓ model guidance runtime delivery integration (#17, #18) (3)
     ✓ Gemini execution gets Gemini-targeted guide while orchestrator uses another provider (#17) 207ms
     ✓ Claude execution gets Anthropic-wide guide while orchestrator uses another provider (#18) 121ms
     ✓ exposure writing is idempotent upon repeated context pulls 95ms
 Test Files  1 passed (1)
      Tests  3 passed (3)
```

### Check 6: Guidance Database & Authorization Integration Test Suite
**Command:**
```bash
pnpm --filter @876/projects-api test:delivery-db src/modules/guidance/guidance.integration.test.ts
```
**Result:** **OBSERVED PASSING** (11 tests passed)
```
 ✓ src/modules/guidance/guidance.integration.test.ts (11 tests) 727ms
   ✓ guidance database and authorization (11)
     ✓ allows only one concurrent delivery claim for a session and digest
     ✓ creates a system-only artifact and drafts without publishing
     ✓ enforces immutable revision rows and concurrent draft numbering
     ✓ requires canary before stable, audits promotion, and rejects stale pointer writes
     ✓ seed drift cannot overwrite Console ownership or publish revisions
     ✓ enforces route authentication and rejects future-scope authoring
     ✓ release actions advance the version once and never twice on a retry
     ✓ keeps organization counters apart from the platform counter
     ✓ audits the verified operator and refuses writes without publish permission
     ✓ records the verified operator and service app for an HTTP release
     ✓ isolates system and organization edits when both scopes share a slug
 Test Files  1 passed (1)
      Tests  11 passed (11)
```

### Check 7: Typecheck Status on Host
- Per shared rules §9: full-repo `tsc --noEmit` is forbidden on this host due to memory constraints (OOM).
- Re-read all touched files for null, BigInt, and await correctness. All imports, types, and schema shapes verified.

---

## 5. File Ownership & Changes Ledger

| File | Status | Description |
| --- | --- | --- |
| `apps/api/src/configuration/guidance.ts` | **Added** | Exposes `modelGuidanceInlineBudget` reading `MODEL_GUIDANCE_INLINE_CHARS` with 6000 default. |
| `apps/api/src/configuration/guidance.test.ts` | **Added** | Unit tests for inline budget configuration. |
| `apps/api/src/modules/guidance/guidance.service.ts` | **Modified** | Exported `ModelGuidanceDeliveryStatus`. Updated `modelGuidanceForExecution` to return `{ model, guidance, status }`, removed blanket catch, logged errors, pinned D1 (`stable`) & D2 (`worker`) in comments, ensured broad-to-specific sort & artifact dedupe. Did NOT touch `guidanceResolve`. |
| `apps/api/src/modules/guidance/guidance.model-guidance.test.ts` | **Modified** | Updated `modelGuidanceForExecution` assertions to verify `delivered`, `disabled`, `unresolved`, `none`, and `failed`. Added tests for gateway developer attribution (G10) and target isolation (#19, G9). |
| `apps/api/src/modules/delivery/delivery.context-service.ts` | **Modified** | Extended `BriefContextPayload` with `warnings?: string[]`. Updated `formatModelGuidance` to inline mandatory guides within budget and format compact recommended guides with `slug@rN`. Added non-delivery notices for `unresolved` and `failed`. Recorded exposures via `recordExposure`. |
| `apps/api/src/modules/delivery/__tests__/delivery.brief-context.test.ts` | **Modified** | Added tests for mandatory inlining, overflow with `MODEL_GUIDANCE_OVERFLOW`, exposure recording, `unresolved` / `failed` notices, and Community silent disabling. |
| `apps/api/src/modules/delivery/__tests__/delivery.model-guidance.integration.test.ts` | **Added** | Database integration tests for requirements #17 and #18, cross-model orchestrator isolation, and idempotent exposure writing. |
| `apps/api/vitest.delivery-db.config.ts` | **Modified** | Added `delivery.model-guidance.integration.test.ts` to delivery DB test configuration include list. |

*Out-of-scope edits:* None. `sdk/src` was not touched by Phase 02 (Phase 03 owns SDK contract). No commits created per instructions.
