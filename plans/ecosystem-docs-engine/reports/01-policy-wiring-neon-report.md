# Phase 1 Report: Ecosystem policy wiring

- Brief: `plans/ecosystem-docs-engine/briefs/01-ecosystem-policy-wiring.md` (including Continuation)
- Repository: `/root/projects/876-projects` (plus `.876/project.json` in `/root/projects/876` and `/root/projects/876-projects-mobile`)
- Branch: `feature/ecosystem-docs-engine`
- Date: 2026-11-19

## Outcome

Completed all allowed Phase 1 policy-wiring steps across `cli/src/**`, `sdk/src/guidance/**`, `apps/api/src/modules/guidance/**`, and `.876/project.json` in all three repositories, without modifying `mcp/**` (reserved for another orchestrator's run per the Continuation; exact MCP patch specification is documented under **Notes for the orchestrator**) and without modifying any Phase 1 wording or guidance body text.

All targeted Vitest suites pass across `sdk` (2 files, 54 tests), `cli` (8 files, 113 tests), `apps/api` guidance (7 files, 84 tests), and read-only `mcp` regression checks (3 files, 28 tests). ESLint passes with 0 errors across all touched files, `cli` and `mcp` pass `tsc --noEmit` with 0 errors, and `sdk` / `apps/api` have 0 type errors in all touched/owned files.

## Work performed

### Root cause of `GUIDANCE_NOT_RESOLVED` and `REPO_CONTRACT_STALE`

Tracing every producer of `GUIDANCE_NOT_RESOLVED`, `REPO_CONTRACT_STALE`, and `repoContract` across `apps/`, `mcp/`, `sdk/`, and `cli/` identified three concrete causes:

1. **Server-side `GUIDANCE_NOT_RESOLVED` (primary cause):**
   - `sdk/src/guidance/resolver.ts:221-222,304-311` sets `result.coreVersion = revision.revision` only when a published `projects-core` entry is present in the resolved set; otherwise `result.coreVersion` stays `0`, setting `guidanceDegraded: true` and pushing `{ code: 'GUIDANCE_NOT_RESOLVED', message: 'Published Core is unavailable; retain the bundled mandatory contract.' }`.
   - `apps/api/src/modules/guidance/guidance.service.ts:966-1028` (`syncSeed()`) created/drafted all `systemGuidanceSeed` artifacts (including `projects-core`, `projects/planning-folder`, and `projects/progressive-docs`), **but only auto-published `projects/cards/*`**. All other system seed entries remained `status: 'draft'` with `stableRevisionId: null`.
   - Because `repository.published(channel, organizationId)` filters strictly to `status === 'published'` with a non-null revision ID, `projects-core` was never returned by `POST /v1/organizations/:org/guidance/resolve` unless manually promoted in Console, causing `coreVersion === 0`, `guidanceDegraded: true`, and `GUIDANCE_NOT_RESOLVED` on every `projects_context` call.
   - **Fix:** Updated `syncSeed()` in `apps/api/src/modules/guidance/guidance.service.ts` to auto-publish `projects-core`, `projects/planning-folder`, and `projects/progressive-docs` alongside `projects/cards/*` (still honoring `result.drift` so Console-managed edits are never overwritten).

2. **Server-side project key resolution for manifest projects:**
   - `.876/project.json` stores the human-readable project key (`PROJ`, `INV`), not the opaque ID (`prj_...`).
   - `apps/api/src/modules/guidance/guidance.service.ts` (`scopesFor`, `resolve`) checked `repository.projectBelongsToTenant(tenantId, input.projectId)`, which queried `where: { tenantId, id: projectId }` only. Passing a project key like `PROJ` silently dropped `projectId` to `undefined` for scopes, project preferences, and release state.
   - **Fix:** Added `resolveProjectId(tenantId, projectRef)` in `apps/api/src/modules/guidance/guidance.repository.ts` matching `OR: [{ id: projectRef }, { key: projectRef.toUpperCase() }]`, and wired `resolveTenantProjectId` in `guidance.service.ts` for both `scopesFor()` and `resolve()`.

3. **Client-side `REPO_CONTRACT_STALE` and fallback `GUIDANCE_NOT_RESOLVED`:**
   - `sdk/src/types/guidance.ts:334-336` defaults `repoContract` to `'unknown'`.
   - `mcp/src/gateway/context.ts:344` invokes `context.guidance` with `{}` and `mcp/src/guidance-tools.ts:54-68` (`resolveAssignmentGuidance`) never reads `.876/project.json`, so `repoContract` always defaulted to `'unknown'` and `sdk/src/guidance/resolver.ts:320-324` always appended `REPO_CONTRACT_STALE` (even in valid repositories).
   - `mcp/src/gateway/context.ts:308-311` (`buildContext`) and `mcp/src/agent-session-tools.ts:494` (`session.start`) never fell back to `.876/project.json`, leaving `issueProject` undefined ("The project for this work is unknown") whenever no Brief, Issue, or `PROJECTS_PROJECT_ID` env var was supplied.
   - Separately, `mcp/src/guidance-tools.ts:78-135` also emits `GUIDANCE_NOT_RESOLVED` and `guidanceDegraded: true` when the HTTP call to `client.guidance.resolve(...)` fails or hits its 3-second `AbortSignal.timeout(3000)`.
   - **Fix:** Implemented `readProjectManifest(cwd)` and `repoContractFromManifest(result)` in `cli/src/project-manifest.ts` (exported from `@876/agent-runtime`, which `mcp` already depends on), wired CLI hooks (`cli/src/integration/hook-run.ts` + `commands.ts`) to resolve project from `.876/project.json`, updated the stale warning command hint in `sdk/src/guidance/resolver.ts` to `eight76 doctor`, and provided the exact `mcp/**` patch below under **Notes for the orchestrator**.

### Steps completed

1. **Step 1 — Project manifest reader (`cli/src/project-manifest.ts`):**
   - Implemented `findProjectManifestPath(cwd)`, `readProjectManifest(cwd)`, `projectManifestSchema` (strict Zod schema for `{ organization, project, profile }`, no version field), and `repoContractFromManifest(result)`.
   - Walks up from `cwd` to locate `.876/project.json` and stops after checking a `.git` boundary so unenrolled repositories do not inherit an unrelated parent directory's manifest.
   - Returns an explicit discriminated result (`ok` | `missing` | `invalid`) so missing or malformed manifests are reported errors, never silent fallbacks.
   - Re-exported from `cli/src/index.ts` (`@876/agent-runtime`).

2. **Step 2 — CLI & server context/policy wiring:**
   - Wired `cli/src/integration/hook-run.ts` (`ensureSession`) and `cli/src/integration/commands.ts` (`hook`) so CLI hook session start resolves `projectKey` from `.876/project.json` when no explicit `PROJECTS_PROJECT_ID` / `PROJECTS_PROJECT_KEY` env var is set (taking precedence over global credentials fallback while keeping env vars highest priority).
   - Fixed `apps/api/src/modules/guidance/guidance.repository.ts` and `guidance.service.ts` (`resolveProjectId`, `resolveTenantProjectId`, `syncSeed` auto-publish for `projects-core`, `projects/planning-folder`, and `projects/progressive-docs`).
   - Updated `sdk/src/guidance/resolver.ts`: `selectGuidanceWinner` preserves D01 locked organization precedence and prefers `sourceMode: 'projects'` on any equal-rank tie; updated `REPO_CONTRACT_STALE` hint text to `run eight76 doctor.`.
   - Documented exact `mcp/**` changes in **Notes for the orchestrator** without editing `mcp/**`.

3. **Step 3 — `eight76 doctor` checks (`cli/src/integration/doctor.ts`, `cli/src/charter-block.ts`, `cli/src/integration/commands.ts`):**
   - Added shared charter-block helper `cli/src/charter-block.ts` (`extractCharterBlock`, `resolveCanonicalCharterPath`, `findRepoRootForCharter`, `checkCharterBlock`).
   - Added `options?: DoctorOptions` (`{ cwd?, canonicalCharterPath? }`) to `runDoctor`, passed `{ cwd: io.cwd }` from `eight76 doctor` in `cli/src/integration/commands.ts`.
   - New check `project manifest`: verifies `.876/project.json` is present, valid against `projectManifestSchema`, and that the referenced project exists in the manifest's organization via the Projects API (matching by project key or ID across connect or platform-key credentials).
   - New check `charter block`: verifies `AGENTS.md` contains the `<!-- BEGIN:876-ecosystem ... -->` to `<!-- END:876-ecosystem -->` block and matches `plans/ecosystem-docs-engine/guidance/charter-block.md` byte-for-byte when the canonical file is reachable (passing as `present-unverified` if the canonical file is unreachable and the block is present).

4. **Step 4 — `eight76 guidance check --strict` (`cli/src/guidance-sync.ts`):**
   - Extended `commandGuidanceCheck` to inspect `AGENTS.md`'s 876-ecosystem charter block whenever the repository has `AGENTS.md` or `.876/project.json`.
   - Reports `edited  AGENTS.md (876 ecosystem charter block differs from canonical)` or `missing AGENTS.md (876 ecosystem charter block missing)`, records the finding in `recordStandardsCheck`, and exits `1` under `--strict` (`0` without `--strict`).

5. **Step 5 — Guidance enforcement (`sdk/src/guidance/seed.ts`):**
   - Set `scopeType: 'organization'` (organization default, `scopeId: null`, matching `preferences` and `DOCUMENT_TEMPLATES`) and `enforcement: 'mandatory'` (which `resolveGuidance` resolves into `result.required`) for `projects/planning-folder` and `projects/progressive-docs`.
   - Changed zero bytes of body text, summaries, or titles.

6. **Step 6 — Repository manifests (`.876/project.json`):**
   - Created `/root/projects/876-projects/.876/project.json` (`organization: org_fa2cfb0bce834ae6a6537830159e5f14`, `project: PROJ`, `profile: standard-development`).
   - Created `/root/projects/876/.876/project.json` (`organization: org_fa2cfb0bce834ae6a6537830159e5f14`, `project: INV`, `profile: standard-development`).
   - Created `/root/projects/876-projects-mobile/.876/project.json` (`organization: org_fa2cfb0bce834ae6a6537830159e5f14`, `project: PROJ`, `profile: standard-development`).

7. **Step 7 — Unit tests and verification:**
   - Created `cli/src/project-manifest.test.ts`, `cli/src/charter-block.test.ts`, `cli/src/integration/doctor.test.ts`.
   - Extended `cli/src/guidance-sync.test.ts`, `sdk/src/guidance/resolver.test.ts`, `sdk/src/guidance/seed-cards.test.ts`, `apps/api/src/modules/guidance/guidance.service.test.ts`, and `apps/api/src/modules/guidance/guidance.repository.test.ts`.

## Changes

| File | Action | Summary |
|---|---|---|
| `cli/src/project-manifest.ts` | Created | Zod-validated `.876/project.json` discovery/reader (`readProjectManifest`, `findProjectManifestPath`, `repoContractFromManifest`) |
| `cli/src/project-manifest.test.ts` | Created | Unit tests for upward walk, `.git` boundary, invalid JSON/schema/extra-key rejection, `repoContract` mapping |
| `cli/src/charter-block.ts` | Created | Charter block extraction, canonical path discovery, and comparison (`checkCharterBlock`, `extractCharterBlock`) |
| `cli/src/charter-block.test.ts` | Created | Unit tests for extraction, CRLF normalization, match/diff/missing/unreachable states, and repo parity |
| `cli/src/index.ts` | Modified | Re-exported `project-manifest` and `charter-block` helpers and types from `@876/agent-runtime` |
| `cli/src/integration/doctor.ts` | Modified | Added `project manifest` (present, valid, project exists via API) and `charter block` checks to `runDoctor` |
| `cli/src/integration/doctor.test.ts` | Created | Unit tests for `runDoctor` manifest/charter checks, `runIntegrationCommand('doctor')`, and hook manifest project resolution |
| `cli/src/integration/commands.ts` | Modified | Passed `{ cwd: io.cwd }` to `runDoctor` and `cwd: io.cwd` to `runHook` |
| `cli/src/integration/hook-run.ts` | Modified | Added optional `cwd` to `HookDeps`; `ensureSession` resolves project from `.876/project.json` when env vars are absent |
| `cli/src/guidance-sync.ts` | Modified | Checked `AGENTS.md` charter block in `commandGuidanceCheck` so `eight76 guidance check --strict` fails on drift/missing |
| `cli/src/guidance-sync.test.ts` | Modified | Added tests for `guidance check --strict` passing on matching charter block and failing on edited/missing charter block |
| `sdk/src/guidance/seed.ts` | Modified | Set `scopeType: 'organization'` and `enforcement: 'mandatory'` on `projects/planning-folder` and `projects/progressive-docs` (no body text edits) |
| `sdk/src/guidance/seed-cards.test.ts` | Modified | Added assertion that `projects/planning-folder` and `projects/progressive-docs` are `mandatory` at `organization` scope |
| `sdk/src/guidance/resolver.ts` | Modified | Tie-break preference for `sourceMode: 'projects'` in `selectGuidanceWinner`; updated `REPO_CONTRACT_STALE` hint to `eight76 doctor` |
| `sdk/src/guidance/resolver.test.ts` | Modified | Updated expected `required`/`optional` sets; added D01 locked org override and `repoContract` tests |
| `apps/api/src/modules/guidance/guidance.repository.ts` | Modified | Added `resolveProjectId(tenantId, projectRef)` matching project `id` or case-insensitive `key` |
| `apps/api/src/modules/guidance/guidance.repository.test.ts` | Modified | Added unit test for `resolveProjectId` |
| `apps/api/src/modules/guidance/guidance.service.ts` | Modified | Wired `resolveTenantProjectId` in `scopesFor`/`resolve`; updated `syncSeed()` to auto-publish `projects-core`, `projects/planning-folder`, and `projects/progressive-docs` |
| `apps/api/src/modules/guidance/guidance.service.test.ts` | Modified | Updated `syncSeed` test for newly auto-published core/required guides; added project key resolution test |
| `/root/projects/876-projects/.876/project.json` | Created | Enrollment manifest for `876-projects` (`PROJ`) |
| `/root/projects/876/.876/project.json` | Created | Enrollment manifest for `876` monorepo (`INV`) |
| `/root/projects/876-projects-mobile/.876/project.json` | Created | Enrollment manifest for `876-projects-mobile` (`PROJ`) |

## Decisions

- **Monorepo project key (`INV`) without calling 876 Projects tools:** Because the prompt explicitly forbade calling 876 Projects MCP tools, the project key for `/root/projects/876` was verified from `plans/ecosystem-docs-engine/research/inventory.md` (which lists all 18 verified 876 Projects project keys: `INV`, `BILL`, `CORE`, `CONS`, `COMM`, `DOC`, `STOR`, `PROJ`, `CLOUD`, `WORK`, `TIME`, `WID`, `CRM`, `ENT`, `PERS`, `UI`, `ACCT`, `TRI`). There is no single "monorepo" project; Invoice is `INV` and `/root/projects/876/AGENTS.md` opens with `Finish **876 Invoice**`, matching the Brief's `(Invoice or the monorepo project; if none fits, use PROJ)`.
- **Manifest schema without version field:** Per pre-launch rules (`00-shared-rules.md`), `projectManifestSchema` is `.strict()` with `{ organization, project, profile }` and rejects extra fields such as `version`.
- **Upward walk stops at `.git`:** `findProjectManifestPath(cwd)` checks `.876/project.json` in each directory and stops after checking a directory containing `.git`, preventing an unenrolled child repository from silently inheriting an unrelated parent directory's manifest.
- **Organization default scope for required guides:** `projects/planning-folder` and `projects/progressive-docs` use `scopeType: 'organization'`, `scopeId: null`, `enforcement: 'mandatory'` — the same organization-default pattern already used by `preferences` and `DOCUMENT_TEMPLATES` in `sdk/src/guidance/seed.ts`. This ranks above `system` (`guidanceScopeRank = 1`), resolves into `result.required`, and allows an organization to lock or customize it at `scopeType: 'organization', scopeId: orgId` (`rank = 2`) without repository text overriding locked org guidance (D01).
- **`runDoctor` optional `DoctorOptions` parameter:** Repository checks (`project manifest` and `charter block`) execute when `options?.cwd` is passed (`eight76 doctor` passes `{ cwd: io.cwd }`), keeping `eight76 connect` and existing host-only `runDoctor(env, fetch)` tests clean.
- **`guidance check` fixture compatibility:** `commandGuidanceCheck` runs the charter block check whenever `AGENTS.md` or `.876/project.json` exists in `repoRoot`, catching drift and missing blocks in real/enrolled repos while leaving minimal synthetic temp repos without `AGENTS.md` unaffected.

## Verification

| Command | Result | Status |
|---|---|---|
| `pnpm --filter @876/projects exec vitest run src/guidance/resolver.test.ts src/guidance/seed-cards.test.ts` | Passed (exit 0): 2 test files, 54 tests passed | observed |
| `pnpm --filter @876/agent-runtime exec vitest run src/project-manifest.test.ts src/charter-block.test.ts src/integration/doctor.test.ts src/guidance-sync.test.ts src/integration/connect.test.ts src/integration/integration.test.ts` | Passed (exit 0): 6 test files, 90 tests passed | observed |
| `pnpm --filter @876/agent-runtime exec vitest run src/cli.test.ts src/guidance-archive.test.ts` | Passed (exit 0): 2 test files, 23 tests passed | observed |
| `pnpm --filter @876/projects-api exec vitest run --config vitest.config.ts src/modules/guidance/guidance.service.test.ts src/modules/guidance/guidance.repository.test.ts src/modules/guidance/guidance.permissions.test.ts src/modules/guidance/guidance.sync.test.ts src/modules/guidance/guidance.model-guidance.test.ts src/modules/guidance/guidance.deliver.test.ts src/modules/guidance/guidance.instruction-archive.test.ts` | Passed (exit 0): 7 test files, 84 tests passed | observed |
| `pnpm --filter @876/projects-mcp exec vitest run src/guidance-tools.test.ts src/gateway/context.test.ts src/gateway/session.test.ts` | Passed (exit 0): 3 test files, 28 tests passed (read-only regression check) | observed |
| `NODE_OPTIONS=--max-old-space-size=4096 pnpm --filter @876/agent-runtime exec tsc --noEmit` | Passed (exit 0): 0 errors | observed |
| `NODE_OPTIONS=--max-old-space-size=4096 pnpm --filter @876/projects-mcp exec tsc --noEmit` | Passed (exit 0): 0 errors | observed |
| `NODE_OPTIONS=--max-old-space-size=4096 pnpm --filter @876/projects exec tsc --noEmit` | Exit 2: 1 pre-existing error in untouched `src/resources/reviews.test.ts:83`; **0 errors in all touched/owned files** | observed |
| `NODE_OPTIONS=--max-old-space-size=6144 pnpm --filter @876/projects-api exec tsc --noEmit` | Exit 1: 266 pre-existing errors (identical count to baseline in `03b-docs-default-on-neon-report.md`); **0 errors in any line added or modified** in `guidance.repository.ts` (L176-188), `guidance.repository.test.ts` (0 errors), `guidance.service.ts` (L134-160, L315-320, L977-1020), or `guidance.service.test.ts` (L345-445) | observed |
| `pnpm --filter @876/agent-runtime exec eslint src/project-manifest.ts src/project-manifest.test.ts src/charter-block.ts src/charter-block.test.ts src/index.ts src/guidance-sync.ts src/guidance-sync.test.ts src/integration/commands.ts src/integration/doctor.ts src/integration/doctor.test.ts src/integration/hook-run.ts` | Passed (exit 0): 0 errors, 0 warnings | observed |
| `pnpm --filter @876/projects exec eslint src/guidance/resolver.ts src/guidance/resolver.test.ts src/guidance/seed.ts src/guidance/seed-cards.test.ts` | Passed (exit 0): 0 errors, 0 warnings | observed |
| `pnpm --filter @876/projects-api exec eslint --config eslint.config.mjs src/modules/guidance/guidance.repository.ts src/modules/guidance/guidance.repository.test.ts src/modules/guidance/guidance.service.ts src/modules/guidance/guidance.service.test.ts` | Passed (exit 0): 0 errors (1 pre-existing unused-import warning on untouched line 41 `retrieveSession`) | observed |
| Smoke test via `tsx -e` reading `.876/project.json` and `checkCharterBlock` across `/root/projects/876-projects`, `/root/projects/876-projects/cli/src`, `/root/projects/876`, `/root/projects/876-projects-mobile` | Passed (exit 0): all 3 manifests valid (`PROJ`, `INV`, `PROJ`), `repoContract: current`; `876-projects` charter `matches`; `876` (currently on `chore/pin-community-repairs-10-15`) and `876-projects-mobile` report `missing-block` | observed |
| `diff -u <(git -C /root/projects/876 show feature/ecosystem-rules:AGENTS.md \| sed -n '15,51p') /root/projects/876-projects/plans/ecosystem-docs-engine/guidance/charter-block.md` | Passed (exit 0): `BYTE-IDENTICAL` | observed |
| `fleet-reap` | Passed (exit 0): no leftover sessions or processes | observed |
| `pnpm guidance:seed` / DB integration tests (`guidance.integration.test.ts`) | Not run (shared rules prohibit running migrations/seed writes against shared databases) | not-run |
| `pnpm agent-tools:build` / `next build` | Not run (explicitly prohibited by `00-shared-rules.md`) | not-run |

## Out-of-scope edits

None. All edits are strictly confined to owned paths (`cli/src/**` excluding `run-finalize*.ts`, `apps/api/src/modules/guidance/**`, `sdk/src/guidance/resolver.ts`, `sdk/src/guidance/seed.ts`, their adjacent tests, the three `.876/project.json` files, and this report). Did not touch `mcp/**`, `src/features/docs/**`, `apps/api/src/modules/docs/**`, `apps/api/src/modules/module-state/**`, `plans/mcp-tool-surface/**`, `scripts/agent-tools/fleet-reap.sh`, `cli/src/run-finalize*.ts`, `AGENTS.md`, or `.gitignore`.

## Not done

- **`mcp/**` context and session wiring:** Intentionally omitted per the Continuation (`mcp/**` belongs to the `mcp-tool-surface` run). Exact file, function, and code changes are specified below in **Notes for the orchestrator**.
- **Live DB `syncSeed()` run:** Not executed against shared databases per `00-shared-rules.md`. Must be run on API deploy (`pnpm guidance:seed`) so `projects-core`, `projects/planning-folder`, and `projects/progressive-docs` are published in the live database.
- **876 Projects MCP calls (`projects_context`, `projects_read`, `execution.report`, `projects_session end`):** Not called per explicit user prompt ("Do NOT call 876 Projects tools.").

## Notes for the orchestrator

### 1. Exact MCP context-resolution changes (deferred from `mcp/**`)

`@876/projects-mcp` already depends on `"@876/agent-runtime": "workspace:^"` (`mcp/package.json:30`), which now exports `readProjectManifest` and `repoContractFromManifest` from `cli/src/index.ts`. Apply these three edits once `mcp-tool-surface` yields `mcp/**`:

#### A. `mcp/src/guidance-tools.ts` — `resolveAssignmentGuidance` (lines 54-68)

Import at top:
```ts
import {
  readProjectManifest,
  repoContractFromManifest,
} from '@876/agent-runtime'
```

Replace lines 54-68 in `resolveAssignmentGuidance`:
```ts
export async function resolveAssignmentGuidance(
  client: ProjectsOperatorClient,
  config: Config,
  input: Partial<GuidanceResolveInput>,
  cwd: string = process.cwd()
) {
  const manifest = readProjectManifest(cwd)
  const manifestProject =
    manifest.status === 'ok' ? manifest.manifest.project : undefined
  const repoContract = input.repoContract ?? repoContractFromManifest(manifest)
  const projectId = input.projectId ?? manifestProject
  const repository = input.repository ?? (await readOriginRemoteUrl(cwd))
  const parsed = guidanceResolveInputSchema.parse({
    bundledCoreVersion: GUIDANCE_CORE_VERSION,
    channel: config.guidanceMode === 'canary' ? 'canary' : 'stable',
    repoContract,
    ...(config.principal?.grant.executionId
      ? { executionId: config.principal.grant.executionId }
      : {}),
    ...input,
    ...(projectId ? { projectId } : {}),
    ...(repository ? { repository } : {}),
  })
```

*Effect:* Any repository with a valid `.876/project.json` sends `repoContract: 'current'` (eliminating `REPO_CONTRACT_STALE`) and `projectId: manifest.project` (which `apps/api/src/modules/guidance/guidance.service.ts` now resolves by key or ID). Missing manifest sends `'missing'`; malformed manifest sends `'stale'`.

#### B. `mcp/src/gateway/context.ts` — `buildContext` (lines 308-375)

Import at top:
```ts
import {
  readProjectManifest,
  repoContractFromManifest,
} from '@876/agent-runtime'
```

Replace lines 308-311 (`issueProject`) and update the `project`, `guidance`, and `docs` builders:
```ts
  const manifestResult = readProjectManifest(process.cwd())
  const manifestError =
    manifestResult.status === 'invalid'
      ? `Invalid project manifest (${manifestResult.path}): ${manifestResult.error}`
      : undefined
  const manifestProject =
    manifestResult.status === 'ok'
      ? manifestResult.manifest.project
      : undefined
  const issueProject =
    stringAt(findKey(assignmentData, 'issue'), ['projectId']) ??
    stringAt(findKey(assignmentData, 'issue'), ['projectKey']) ??
    process.env.PROJECTS_PROJECT_ID ??
    manifestProject
```

In `builders.project` (line 328):
```ts
      if (!issueProject) {
        return manifestError ? unavailable(manifestError) : undefined
      }
```

In `builders.guidance` (line 344):
```ts
      const resolved = await run(deps, extra, 'context.guidance', {
        repoContract: repoContractFromManifest(manifestResult),
        ...(issueProject ? { projectId: issueProject } : {}),
      })
```

In `builders.docs` (line 367):
```ts
      if (!issueProject) return unavailable(manifestError ?? PROJECT_UNKNOWN)
```

*Effect:* When no Brief, Issue, or `PROJECTS_PROJECT_ID` is passed, `projects_context` resolves `project`, `docs`, and `guidance` from `.876/project.json` instead of reporting `The project for this work is unknown`. Invalid manifests surface an explicit `Unavailable: Invalid project manifest (...)` error rather than silently falling back. Both `context.project` (`handleProjectOverviewGet`) and `context.docs` (`software.service.ts`) already accept project keys (`PROJ`, `INV`).

*Test note for `mcp/src/gateway/context.test.ts`:* Existing tests running inside `/root/projects/876-projects` will now discover `/root/projects/876-projects/.876/project.json` unless `cwd` is isolated or mocked; verify tests that expect `PROJECT_UNKNOWN` run with a temp `cwd` lacking `.876/project.json`.

#### C. `mcp/src/agent-session-tools.ts` — `session.start` handler (line 494)

Import at top:
```ts
import { readProjectManifest } from '@876/agent-runtime'
```

Replace line 494 (`const project = a.project ?? process.env.PROJECTS_PROJECT_ID`):
```ts
            const manifestResult =
              !a.project && !a.issue && !process.env.PROJECTS_PROJECT_ID
                ? readProjectManifest(process.cwd())
                : null
            if (manifestResult?.status === 'invalid')
              return toolError(
                'projects/invalid-manifest',
                `Invalid project manifest (${manifestResult.path}): ${manifestResult.error}`
              )
            const project =
              a.project ??
              process.env.PROJECTS_PROJECT_ID ??
              (manifestResult?.status === 'ok'
                ? manifestResult.manifest.project
                : undefined)
```

*Effect:* `projects_session start` without `project` or `issue` uses the manifest's `project` key (lines 504-508 already send non-ID strings as `{ projectKey: project }`). Invalid manifests fail explicitly with `projects/invalid-manifest`.

---

### 2. `.gitignore` blocks committing `.876/project.json` in `876-projects` and `876`

Both `/root/projects/876-projects/.gitignore:74` and `/root/projects/876/.gitignore:74` currently contain:
```gitignore
.876/
```
Because `.876/` ignores the entire directory, `git status` hides `.876/project.json` in both repos. Before committing `.876/project.json`, change line 74 in both `.gitignore` files to match the `.codex/*` pattern right below it:
```gitignore
.876/*
!.876/project.json
```
(`/root/projects/876-projects-mobile/.gitignore` does not ignore `.876/`, so `.876/project.json` already appears as untracked there.)

### 3. Sibling repository branch and charter-block state

- **`/root/projects/876`:** Currently checked out on branch `chore/pin-community-repairs-10-15` (not `feature/ecosystem-rules`), so `AGENTS.md` in its current working tree does not have the `876-ecosystem` charter block. Verified via read-only `git show feature/ecosystem-rules:AGENTS.md` that the charter block on `feature/ecosystem-rules` is byte-identical to `plans/ecosystem-docs-engine/guidance/charter-block.md`. Note that `/root/projects/876/.876/project.json` was written in the working tree (gitignored, so it stays in place when switching branches).
- **`/root/projects/876-projects-mobile`:** On `main`; `.876/project.json` is written (`PROJ`), and `AGENTS.md` does not yet contain the `<!-- BEGIN:876-ecosystem ... -->` charter block (orchestrator-owned wording).

### 4. Production seed step to clear `GUIDANCE_NOT_RESOLVED`

After deploying the updated `apps/api` and `sdk`, run `pnpm guidance:seed` (`apps/api/src/scripts/sync-guidance.ts`) against the target database. `syncSeed()` will now promote `projects-core`, `projects/planning-folder` (`organization:*`, `mandatory`), and `projects/progressive-docs` (`organization:*`, `mandatory`) to canary and stable (unless Console-drifted), clearing `coreVersion: 0` / `GUIDANCE_NOT_RESOLVED` on live `POST /guidance/resolve` calls.


## Fix pass 1

Addressed review findings F01–F06 from `plans/ecosystem-docs-engine/reports/01-review.md` (F07 left for the orchestrator; `mcp/**`, `src/**`, `sdk/src/types/**`, `apps/api/src/modules/software/**`, and `apps/api/src/modules/docs/**` untouched).

### Findings applied

- **F01 (`.gitignore` tracks only `.876/project.json` in `876-projects` and `876`):**
  - `/root/projects/876-projects/.gitignore:74-75`: replaced `.876/` with `.876/*` and `!.876/project.json`.
  - `/root/projects/876/.gitignore:74-75`: replaced `.876/` with `.876/*` and `!.876/project.json`.
  - Verified in both repos: `git check-ignore .876/project.json` prints nothing (exit 1 = not ignored), `git check-ignore -v .876/project.json` prints the negation match `.gitignore:75:!.876/project.json	.876/project.json` (Git's `-v` explanation that the path is un-ignored), `git check-ignore -v .876/other.json` and `.876/cache/x` remain ignored by `.gitignore:74:.876/*`, and `git status -uall -s .876/` lists only `?? .876/project.json`.
- **F02 (`syncSeed` retires orphaned system-scope required guides + unit test):**
  - `sdk/src/guidance/seed.ts:838-841`: exported `ORGANIZATION_REQUIRED_GUIDES: ReadonlySet<string>` (no body text changed).
  - `apps/api/src/modules/guidance/guidance.service.ts:3,972-975,1036-1060`: imported `ORGANIZATION_REQUIRED_GUIDES`, reused it in `AUTO_PUBLISHED_SEED_SLUGS`, and updated `syncSeed()` so after syncing/publishing each organization-scope guide in `ORGANIZATION_REQUIRED_GUIDES`, any non-retired, non-protected legacy system-scope artifact (`retrievePlatform(slug, 'system', null)`) is retired via `repository.release(legacySystem.id, null, 'retire', repository.serviceActor('system-seed'), legacySystem.stableRevisionId)`.
  - `apps/api/src/modules/guidance/guidance.service.test.ts:349-512`: updated the existing `syncSeed` mock so fresh seed runs return `null` for legacy system rows, and added `retires an orphaned system-scope projects/planning-folder artifact when syncing organization-scope required guides` verifying organization-scope creation/publication, legacy system-scope retirement, and idempotency when already retired.
- **F03 (Doctor remediation text for drifted charter block):**
  - `cli/src/integration/doctor.ts:260-266`: changed `case 'differs'` detail to `AGENTS.md charter block differs from canonical (${charter.canonicalPath}); copy the block from the canonical file`.
  - `cli/src/integration/doctor.test.ts:282-285`: tightened assertion to match the exact new detail string.
- **F04 (Removed unrequested `sourceMode` tie-break in `selectGuidanceWinner`):**
  - `sdk/src/guidance/resolver.ts:69-72`: removed `sourceOrder` and the `'sourceMode' in artifact` cast, restoring `return [...tied].sort((a, b) => teamOrder(a) - teamOrder(b))[0]!.artifact`.
  - `sdk/src/guidance/resolver.test.ts:1079-1112`: renamed the test to `ensures an organization-locked guide wins over a project-scope guide and clears REPO_CONTRACT_STALE when repoContract is current` and removed unused `sourceMode` properties.
- **F05 (Hook fails explicitly instead of falling back to credentials on invalid manifest + unit test):**
  - `cli/src/integration/hook-run.ts:645-670,1211-1217`: skipped manifest lookup when `parent` is provided; when `manifestResult?.status === 'invalid'`, returned `.876/project.json invalid: ${manifestResult.error}` without consulting credentials or calling `api.start`, and emitted it via `contextOutput(harness, event.kind, diagnostic)` in `case 'tool':`.
  - `cli/src/integration/doctor.test.ts:8,375-435`: added `hook does not fall back to credentials when manifest is invalid` proving credentials `projectKey: 'CRED'` is ignored, `api.start` is not called, and `additionalContext` reports `.876/project.json invalid:`.
- **F06 (Direct `repository.resolveProjectId` call + complete test mocks):**
  - `apps/api/src/modules/guidance/guidance.service.ts:135-141`: deleted the `optionalRepoFn('resolveProjectId')` / `projectBelongsToTenant` fallback branch in `resolveTenantProjectId` and called `repository.resolveProjectId(tenantId, projectRef)` directly.
  - `apps/api/src/modules/guidance/guidance.repository.ts:176-190`: normalized `projectRef.trim()` (returning `null` if blank) while keeping `OR: [{ id: normalized }, { key: normalized.toUpperCase() }]`.
  - `apps/api/src/modules/guidance/guidance.service.test.ts:29,109-111,149,514-549`, `apps/api/src/modules/guidance/guidance.model-guidance.test.ts:15,133-135`, `apps/api/src/modules/guidance/guidance.instruction-archive.test.ts:29,162-164`: added `resolveProjectId` to repository mocks and removed the dynamic mock mutation hack in `guidance.service.test.ts`.
- **F07:** Orchestrator-owned; untouched.

### Verification (Fix pass 1)

| Command | Result | Status |
|---|---|---|
| `git -C /root/projects/876-projects check-ignore .876/project.json` | Exit 1, empty output (not ignored); `-v` prints `.gitignore:75:!.876/project.json	.876/project.json` (negation match); `-v .876/other.json` prints `.gitignore:74:.876/*	.876/other.json` (ignored); `git status -uall -s .876/` prints `?? .876/project.json` | observed |
| `git -C /root/projects/876 check-ignore .876/project.json` | Exit 1, empty output (not ignored); `-v` prints `.gitignore:75:!.876/project.json	.876/project.json` (negation match); `-v .876/other.json` prints `.gitignore:74:.876/*	.876/other.json` (ignored); `git status -uall -s .876/` prints `?? .876/project.json` | observed |
| `pnpm --filter @876/projects exec vitest run src/guidance/resolver.test.ts src/guidance/seed-cards.test.ts` | Passed (exit 0): 2 test files, 54 tests passed | observed |
| `pnpm --filter @876/projects exec vitest run src/guidance/` | Passed (exit 0): 7 test files, 99 tests passed | observed |
| `pnpm --filter @876/agent-runtime exec vitest run src/project-manifest.test.ts src/charter-block.test.ts src/integration/doctor.test.ts src/guidance-sync.test.ts src/integration/connect.test.ts src/integration/integration.test.ts src/cli.test.ts src/guidance-archive.test.ts` | Passed (exit 0): 8 test files, 114 tests passed (includes new F05 test) | observed |
| `pnpm --filter @876/projects-api exec vitest run --config vitest.config.ts src/modules/guidance/guidance.service.test.ts src/modules/guidance/guidance.repository.test.ts src/modules/guidance/guidance.permissions.test.ts src/modules/guidance/guidance.sync.test.ts src/modules/guidance/guidance.model-guidance.test.ts src/modules/guidance/guidance.deliver.test.ts src/modules/guidance/guidance.instruction-archive.test.ts` | Passed (exit 0): 7 test files, 85 tests passed (includes new F02 test) | observed |
| `pnpm --filter @876/projects-mcp exec vitest run src/guidance-tools.test.ts src/gateway/context.test.ts src/gateway/session.test.ts` | Passed (exit 0): 3 test files, 28 tests passed (read-only regression check) | observed |
| `NODE_OPTIONS=--max-old-space-size=4096 pnpm --filter @876/agent-runtime exec tsc --noEmit` | Passed (exit 0): 0 errors | observed |
| `NODE_OPTIONS=--max-old-space-size=4096 pnpm --filter @876/projects-mcp exec tsc --noEmit` | Passed (exit 0): 0 errors | observed |
| `NODE_OPTIONS=--max-old-space-size=4096 pnpm --filter @876/projects exec tsc --noEmit` | Exit 1 (tsc exit 2): 1 pre-existing error in untouched `src/resources/reviews.test.ts:83`; 0 errors in all touched/owned files | observed |
| `NODE_OPTIONS=--max-old-space-size=6144 pnpm --filter @876/projects-api exec tsc --noEmit` | Exit 1: 266 pre-existing errors (unchanged from baseline); 0 errors on any line added or modified in `guidance.repository.ts`, `guidance.service.ts`, `guidance.service.test.ts`, `guidance.model-guidance.test.ts`, or `guidance.instruction-archive.test.ts` | observed |
| `pnpm --filter @876/agent-runtime exec eslint src/integration/doctor.ts src/integration/doctor.test.ts src/integration/hook-run.ts && pnpm --filter @876/projects exec eslint src/guidance/resolver.ts src/guidance/resolver.test.ts src/guidance/seed.ts && pnpm --filter @876/projects-api exec eslint --config eslint.config.mjs src/modules/guidance/guidance.repository.ts src/modules/guidance/guidance.service.ts src/modules/guidance/guidance.service.test.ts src/modules/guidance/guidance.model-guidance.test.ts src/modules/guidance/guidance.instruction-archive.test.ts` | Passed (exit 0): 0 errors (1 pre-existing unused-import warning on untouched `guidance.service.ts:42`) | observed |
| `fleet-reap` | Passed (exit 0): no leftover sessions or processes | observed |
