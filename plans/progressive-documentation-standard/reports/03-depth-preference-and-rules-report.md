---
brief: 03-depth-preference-and-rules
status: completed
result: Steps 1–6 are complete and verified. Steps 1–3 implemented the SDK docs.depth preference, rule minDepth levels, and resolveDocsRequirements filtering; Steps 4–6 wired checkUnits, briefDocsRequirements, evaluateRunDocs, takeBriefSnapshot, depth-filtered compactDocsTemplate, the API depth result field, and the MCP 'Depth: {depth}.' result line.
worker:
  harness: antigravity
  account: unknown
  model: Gemini 4 Argon (High)
  effort: high
started: 2026-11-14T19:35:00Z
ended: 2026-11-14T19:59:30Z
attempt: 2
---

# Phase 3 report (Steps 1–3): Depth preference and rules

## Confirm first

1. **How an API module reads an effective preference for a project**:
   - `resolveForProject(organizationId, projectId, ['docs.depth'])` from `apps/api/src/modules/preferences/index.js` (`apps/api/src/modules/preferences/preferences.service.ts` line 327).
   - **Return shape**: `Promise<ResolvedPreference[]>` where each entry has `{ key: string, value: unknown, default: unknown, effectiveScopeType: PreferenceScopeType | 'default' | 'edition', effectiveScopeId: string | null, locked: boolean, lockedBy: PreferenceScopeType | 'edition' | null, revision: number | null, agentLabel: string | null, display: string | null }`.
   - Note: `writeBatch` in `apps/api/src/modules/docs/docs.units.repository.ts` (lines 78–83) already calls `resolveForProject(organizationId, projectId, ['docs.approval'])`.
   - `agentPreferences(organizationId, projectId)` in `apps/api/src/modules/preferences/preferences.service.ts` (line 298) resolves all `agentVisible` preferences and returns the same `Promise<ResolvedPreference[]>` shape; `resolveForProject` is the targeted helper for specific keys.

2. **Preference group `docs` in `sdk/src/preferences/definitions.ts` and `catalog.ts`**:
   - Phase 14 (Wave 0) already added `'docs'` to `PreferenceGroup` and `docs: 'Documentation'` to `PREFERENCE_GROUP_LABELS` in `sdk/src/preferences/definitions.ts` (lines 5–15), along with `docs.approval` in `sdk/src/preferences/catalog.ts`.
   - Step 1 added `docs.depth` to the existing `docs` group in `sdk/src/preferences/catalog.ts` without recreating the group.

3. **Snapshotted preference keys and Run snapshot location**:
   - `takeBriefSnapshot` in `apps/api/src/modules/delivery/delivery.brief-snapshot.ts` (lines 99–104) currently calls `resolveForProject(organizationId, projectId, ['writing.style', 'briefs.detailLevel', 'reports.style', 'delegation.briefSizeLimits'])` and stores the returned `ResolvedPreference[]` in `BriefSnapshot.preferences`.
   - A Run's own policy/preference snapshot is built at Run creation in `createRun` (`apps/api/src/modules/delivery/delivery.service.ts` lines 517–530) via `buildRunPolicySnapshot` (`apps/api/src/modules/delivery/delivery.policy-snapshot.ts` line 125, validated by `trackingPolicySnapshotSchema` in `sdk/src/run-finalization-snapshot.ts`) and stored in `Run.trackingPolicySnapshot`. In addition, Brief snapshots on the Run store `preferences: ResolvedPreference[]` via `takeBriefSnapshot`.

4. **All callers of `resolveDocsRequirements`**:
   - `checkUnits` in `apps/api/src/modules/docs/docs.units.ts` (line 107)
   - `briefDocsRequirements` in `apps/api/src/modules/docs/docs.brief.ts` (line 53)
   - `evaluateRunDocs` in `apps/api/src/modules/docs/docs.reconcile.ts` (line 143)

## What Steps 1–3 Did

1. **Step 1 — Preference (`sdk/src/preferences/catalog.ts`, `sdk/src/preferences/catalog.test.ts`)**:
   - Added `docs.depth` to `PREFERENCE_CATALOG` in group `'docs'` with label `'Documentation depth'`, description from `guidance/agent-text.md` §1, scopes `['organization', 'team', 'project']`, schema `z.enum(['basic', 'standard', 'extensive'])`, default `'standard'`, `enforced: true`, `agentVisible: true`, `agentLabel: 'docs depth'`, and `display: words`.
   - Added unit test in `sdk/src/preferences/catalog.test.ts` verifying `docs.depth` defaults to `'standard'`, is enforced and agent-visible, accepts `'basic' | 'standard' | 'extensive'`, and updated the ordered keys test.

2. **Step 2 — Rules (`sdk/src/docs-rules.ts`)**:
   - Added `minDepth: DocsDepth` to `DocsRule`.
   - Set `minDepth: 'standard'` on all existing entries of `DOCS_RULES`.
   - Added `permissions` (`minDepth: 'extensive'`, `tier: 'behaviour'`, `kind: 'permissions'`) directly before `business-rule` and removed `permissions?|` from the `business-rule` path regex.
   - Added `runbook` (`minDepth: 'extensive'`, `tier: 'behaviour'`, `kind: 'runbook'`) directly before `config`.
   - Added `ui-surface` (`minDepth: 'extensive'`, `tier: 'behaviour'`, `kind: 'ui-surface'`) directly before `component`.
   - Added `minDepth: 'basic'` to `DOCS_STATE_RULES.containerOverview` and `DOCS_STATE_RULES.featureIssue`, and added `DOCS_STATE_RULES.packageQuickstart` (`id: 'package-quickstart'`, `tier: 'behaviour'`, `kind: 'quickstart'`, `minDepth: 'extensive'`).

3. **Step 3 — Resolver (`sdk/src/docs-requirements.ts`, `sdk/src/docs-requirements.test.ts`)**:
   - Extended `ResolveDocsRequirementsInput` with `depth?: DocsDepth` (defaulting to `'standard'`), `pages?: readonly DocsExistingPage[]`, `sdkResourceContainers?: readonly string[]`, and `quickstartContainers?: readonly string[]`.
   - Updated `ruleFor` in `sdk/src/docs-requirements.ts` so rules with `docsDepthRank(rule.minDepth) > docsDepthRank(depth)` are skipped and the path falls through to the next matching path rule (without the pathless `module` fallback claiming a path that matched a skipped higher-depth path rule).
   - Updated `defaultName` for `ui-surface` so Next.js `page.tsx` / `index.tsx` routes use their parent segment name rather than `page` / `index`.
   - Added `packageQuickstart` state-rule evaluation in `resolveDocsRequirements`: at depth `extensive`, a `library-sdk` container that has at least one non-stub `sdk-resource` page (via `pages` or `sdkResourceContainers`) and no non-stub `quickstart` page (via `pages` or `quickstartContainers`) gets the `package-quickstart` requirement.
   - Added unit tests in `sdk/src/docs-requirements.test.ts` covering `basic`, `standard`, and `extensive` depths for `['src/app/invoices/page.tsx', 'src/server/routes/invoices.ts', 'src/lib/late-fees.ts']` in a `web-app` container, `permissions.ts` at `extensive` vs `standard`, fallthrough from `runbook` to `config` at `standard`, and `packageQuickstart` for a `library-sdk` container.

## Observed Commands and Results

| Command | Result | Status |
| ------- | ------ | ------ |
| `pnpm --filter @876/projects exec vitest run src/docs-requirements.test.ts src/preferences` | 4 test files passed, 57 tests passed (`src/docs-requirements.test.ts`: 23 passed; `src/preferences/catalog.test.ts`: 11 passed; `src/preferences/resolver.test.ts`: 20 passed; `src/preferences/profiles.test.ts`: 3 passed) in 1.98s | Observed |
| `pnpm exec prettier --write sdk/src/preferences/catalog.ts sdk/src/preferences/catalog.test.ts sdk/src/docs-rules.ts sdk/src/docs-requirements.ts sdk/src/docs-requirements.test.ts && pnpm exec eslint sdk/src/preferences/catalog.ts sdk/src/preferences/catalog.test.ts sdk/src/docs-rules.ts sdk/src/docs-requirements.ts sdk/src/docs-requirements.test.ts` | Exit 0, no lint or formatting issues | Observed |

## Remaining for Steps 4–6

The worker implementing Steps 4–6 in `apps/api` and `mcp` (plus any schema updates in `sdk/src/types/docs-units.ts` or `sdk/src/run-finalization-snapshot.ts` if needed) should consume the following SDK exports and signatures:

1. **New/Updated Exports from `@876/projects` and `@876/projects/contracts`**:
   - Preference key `'docs.depth'` in `PREFERENCE_CATALOG` (`@876/projects/preferences`), with values `'basic' | 'standard' | 'extensive'` (`DocsDepth`, default `'standard'`).
   - `DOCS_DEPTHS`, `type DocsDepth`, `docsDepthRank(depth: DocsDepth): number`, and `compactDocsTemplate(kind: DocsUnitKind, depth?: DocsDepth): string` from `sdk/src/docs-templates.ts` (re-exported from `@876/projects` and `@876/projects/contracts`).
   - `DocsRule` in `sdk/src/docs-rules.ts` now includes `minDepth: DocsDepth`.
   - `DOCS_STATE_RULES.packageQuickstart` in `sdk/src/docs-rules.ts`.
   - `resolveDocsRequirements(input: ResolveDocsRequirementsInput): DocsRequirement[]` in `sdk/src/docs-requirements.ts`, where `ResolveDocsRequirementsInput` accepts:
     ```ts
     export interface DocsExistingPage {
       unitKey?: string | null
       unitKind?: string | null
       kind?: string | null
       unitStatus?: string | null
       status?: string | null
       container?: string | null
     }

     export interface ResolveDocsRequirementsInput {
       paths: readonly string[]
       depth?: DocsDepth
       profile?: Pick<DocsProjectProfile, 'containers'> | null
       owners?: Readonly<Record<string, string | null | undefined>>
       documentedContainers?: readonly string[]
       sdkResourceContainers?: readonly string[]
       quickstartContainers?: readonly string[]
       pages?: readonly DocsExistingPage[]
       featureIssue?: boolean
     }
     ```
     Note: Passing `pages: state.pages` (in `checkUnits`) or `pages` (in `evaluateRunDocs`) automatically enables `packageQuickstart` detection for `library-sdk` containers at `depth: 'extensive'` because `state.pages` / `pages` items already have `{ unitKey, unitKind, unitStatus }`. Alternatively, callers can pass `sdkResourceContainers` and `quickstartContainers`.

2. **Step 4 — Callers (`apps/api/src/modules/docs/docs.units.ts`, `docs.brief.ts`, `docs.reconcile.ts`, `apps/api/src/modules/delivery/delivery.brief-snapshot.ts`)**:
   - In `checkUnits` (`apps/api/src/modules/docs/docs.units.ts` line 107):
     - Resolve effective `docs.depth` for `(organizationId, projectId)` via `resolveForProject(organizationId, projectId, ['docs.depth'])` (defaulting to `'standard'`).
     - Pass `depth` and `pages: state.pages` to `resolveDocsRequirements({ paths: pathStrings, depth, profile: state.profile, owners: ..., documentedContainers, pages: state.pages, featureIssue })`.
     - Include `depth` in the object returned by `checkUnits` (and add `depth: z.enum(DOCS_DEPTHS).default('standard')` or `z.enum(DOCS_DEPTHS)` to `docsCheckUnitsResultSchema` in `sdk/src/types/docs-units.ts`).
   - In `briefDocsRequirements` (`apps/api/src/modules/docs/docs.brief.ts` line 53):
     - Resolve effective `docs.depth` for the project (using the tenant's `organizationId` or project preferences) and pass `depth` to `resolveDocsRequirements`.
   - In `evaluateRunDocs` (`apps/api/src/modules/docs/docs.reconcile.ts` line 143):
     - Read `docs.depth` from the Run's preference snapshot, falling back to the project's effective `docs.depth` preference when the snapshot has none, and pass `depth` (and `pages`) to `resolveDocsRequirements`.
   - In `takeBriefSnapshot` (`apps/api/src/modules/delivery/delivery.brief-snapshot.ts` line 99):
     - Add `'docs.depth'` to the keys array passed to `resolveForProject(organizationId, projectId, [...])` (and to the Run's preference snapshot if stored on `Run`).

3. **Step 5 — Templates by depth (`apps/api/src/modules/docs/docs.units.ts`)**:
   - At lines 184–185 of `apps/api/src/modules/docs/docs.units.ts`, pass `depth` as the second argument to `compactDocsTemplate(r.kind, depth)` and `compactDocsTemplate(m.kind, depth)`.

4. **Step 6 — Result (`mcp/src/docs-unit-tools.ts`, `sdk/src/types/docs-units.ts`)**:
   - Ensure `docsCheckUnitsResultSchema` (`sdk/src/types/docs-units.ts` line 79) carries `depth: z.enum(DOCS_DEPTHS)` (or `.default('standard')` for backward compatibility in fixtures).
   - In `formatDocsCheck(data)` (`mcp/src/docs-unit-tools.ts` line 27), prepend `Depth: ${data.depth}.` on its own first line before `header`.

## Orchestrator review of steps 1-3 (attempt 1)

Built on the second server (agy3, Gemini 4 Argon high; wrapper record `EXITED reason=ok code=0 ran=13m`), fetched over ssh and applied here. Re-run (observed): `docs-requirements`, `preferences` and `docs-templates` tests 5 files / 161 passed; eslint clean on the changed SDK files. `docs.depth` defaults to `standard`; rules carry `minDepth`; the resolver skips rules above the depth. Steps 4-6 (API and MCP callers) are still to do and will be reviewed separately.

## Steps 4-6

### What Steps 4–6 Did

1. **Step 4 — Callers (`apps/api/src/modules/docs/docs.units.ts`, `apps/api/src/modules/docs/docs.brief.ts`, `apps/api/src/modules/docs/docs.reconcile.ts`, `apps/api/src/modules/delivery/delivery.brief-snapshot.ts`)**:
   - `checkUnits` (`apps/api/src/modules/docs/docs.units.ts`): resolves the effective `docs.depth` preference via `resolveForProject(organizationId, projectId, ['docs.depth'])` (defaulting to `'standard'`), passes `depth` and `pages: state.pages` to `resolveDocsRequirements`, and includes `depth` in the parsed `docsCheckUnitsResultSchema` result.
   - `briefDocsRequirements` (`apps/api/src/modules/docs/docs.brief.ts`): resolves the project's effective `docs.depth` preference (via `tenants.resolveOrganizationId(tenantId)` and `resolveForProject`) and passes `depth` to `resolveDocsRequirements`.
   - `evaluateRunDocs` (`apps/api/src/modules/docs/docs.reconcile.ts`): extracts `docs.depth` from the Run's preference snapshot (`extractSnapshotDocsDepth` over `Run` / `Brief` / `Execution` snapshots), falls back to the project's effective `docs.depth` preference via `resolveForProject` when the snapshot has none, and passes `depth` and `pages` to `resolveDocsRequirements`.
   - `takeBriefSnapshot` (`apps/api/src/modules/delivery/delivery.brief-snapshot.ts`): added `'docs.depth'` to the snapshotted preference keys passed to `resolveForProject`.

2. **Step 5 — Templates by depth (`apps/api/src/modules/docs/docs.units.ts`)**:
   - Passed `depth` as the second argument to `compactDocsTemplate(r.kind, depth)` and `compactDocsTemplate(m.kind, depth)` when attaching compact templates in `checkUnits`.

3. **Step 6 — Result (`sdk/src/types/docs-units.ts`, `mcp/src/docs-unit-tools.ts`)**:
   - Added `depth: z.enum(DOCS_DEPTHS).default('standard')` to `docsCheckUnitsResultSchema` in `sdk/src/types/docs-units.ts`.
   - Updated `formatDocsCheck(data)` in `mcp/src/docs-unit-tools.ts` so the text result of `docs_check` starts with `Depth: ${depth}.` on its own first line.

4. **Tests (`apps/api/src/modules/docs/__tests__/docs.units.test.ts`, `docs.brief.test.ts`, `docs.reconcile.test.ts`, `mcp/src/docs-unit-tools.test.ts`)**:
   - `docs.units.test.ts`: verified `checkUnits` for a project with `docs.depth: 'basic'` returns `depth: 'basic'`, no path requirements, and depth-filtered compact templates (`templates.feature` at `'basic'`).
   - `docs.brief.test.ts`: verified `briefDocsRequirements` respects the project's effective `docs.depth` (`'basic'` vs `'extensive'`).
   - `docs.reconcile.test.ts`: verified `evaluateRunDocs` uses the Run's snapshotted `docs.depth` first and falls back to the effective `docs.depth` preference when no snapshot is present.
   - `mcp/src/docs-unit-tools.test.ts`: verified `docs_check` and `formatDocsCheck` emit `Depth: {depth}.` on the first line.

### Observed Commands and Results (Steps 4–6)

| Command | Result | Status |
| ------- | ------ | ------ |
| `pnpm --filter @876/projects exec vitest run src/docs-requirements.test.ts src/preferences` | 4 test files passed (4), 57 tests passed (57) in 806ms | Observed |
| `pnpm --filter @876/projects-mcp exec vitest run src/docs-unit-tools.test.ts` | 1 test file passed (1), 8 tests passed (8) in 5.63s | Observed |
| `pnpm --filter @876/projects-api exec vitest run src/modules/docs/__tests__/docs.units.test.ts src/modules/docs/__tests__/docs.brief.test.ts src/modules/docs/__tests__/docs.reconcile.test.ts src/modules/delivery/__tests__/delivery.brief-snapshots.test.ts --maxWorkers=2` | 4 test files passed (4), 42 tests passed (42) in 14.03s | Observed |
| `pnpm --filter @876/projects-api exec vitest run src/modules/docs --maxWorkers=2` | 26 test files passed, 4 skipped (30 total); 257 tests passed, 39 skipped (296 total) in 78.50s | Observed |
| `pnpm exec prettier --write ... && pnpm exec eslint ...` (on the 10 modified files) | Exit 0 (0 errors, 1 pre-existing warning) | Observed |

## Orchestrator review of steps 4-6 (attempt 1)

Built by agy2 on Gemini 4 Argon high (wrapper record `EXITED reason=ok code=0 ran=11m`). Re-run by the orchestrator (observed): API `src/modules/docs` and `src/modules/delivery` with `--maxWorkers=2`: 1070 passed, 2 failed, 162 skipped (database integration suites and four Team authorization tests that need `listen`: not runnable here). The 2 failures were `delivery.report-service.test.ts` fixtures that predate this phase (the report contract has required `How it works now` since the definitions plan); fixed separately in `21ce2758`, file now 40/40. MCP `docs-unit-tools` 8 passed, SDK `docs-requirements` and `preferences` 57 passed; eslint on the changed files: 0 errors. `docs_check` carries a test at `basic`, `standard` and `extensive`, and its first result line is `Depth: {depth}.` Not run: type-checks (host OOM).
