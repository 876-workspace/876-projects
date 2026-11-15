---
size: medium
dependsOn:
  - 02-templates-and-page-kinds
scopePaths:
  - sdk/src/preferences/catalog.ts
  - sdk/src/preferences/catalog.test.ts
  - sdk/src/docs-rules.ts
  - sdk/src/docs-requirements.ts
  - sdk/src/docs-requirements.test.ts
  - apps/api/src/modules/docs/docs.units.ts
  - apps/api/src/modules/docs/docs.brief.ts
  - apps/api/src/modules/docs/docs.reconcile.ts
  - apps/api/src/modules/delivery/delivery.brief-snapshot.ts
  - mcp/src/docs-unit-tools.ts
forbiddenPaths:
  - apps/api/prisma
  - apps/api/src/modules/delivery/delivery.completion.ts
---

# Phase 3: Depth preference and rules

Size: M. Worker: Gemini Flash High. Depends on: Phase 2. Not split.

## Goal

An organization, team or project chooses `basic`, `standard` or `extensive`, and `docs_check` lists only what that depth requires. Proven by the SDK and API tests below at each of the three depths.

## Confirm first (orchestrator, before launch)

- How an API module reads an effective preference for a project. `agentPreferences(organizationId, projectId)` is used in `apps/api/src/modules/guidance/guidance.service.ts`; name the function the docs module should call and its return shape here.
- The group type of `definePreference` in `sdk/src/preferences/catalog.ts` and where group labels are defined. Phase 14 (Wave 0) already added the group `docs` with `docs.approval`; this brief adds `docs.depth` to it and does not create the group again. Correct step 1 before launch.
- Which keys `apps/api/src/modules/delivery/delivery.brief-snapshot.ts` snapshots (line ~101 lists `briefs.detailLevel`) and where a Run's own preference snapshot is taken.

## Context

- `sdk/src/docs-rules.ts`: `DocsRule` (line 21), `DOCS_RULES` (line 56, ordered: first match wins), `DOCS_STATE_RULES` (line 201), `DOCS_MESSAGES` (line 221).
- `sdk/src/docs-requirements.ts`: `ResolveDocsRequirementsInput` (line 33), `resolveDocsRequirements` (line 118).
- Callers of `resolveDocsRequirements`: `checkUnits` in `apps/api/src/modules/docs/docs.units.ts` (line 54), `briefDocsRequirements` in `docs.brief.ts` (line 37), `evaluateRunDocs` in `docs.reconcile.ts` (line 15). Find any other with `grep -rn "resolveDocsRequirements(" apps sdk mcp cli src`.
- `plans/progressive-documentation-standard/guidance/agent-text.md` §1 (`docs.depth` only), §2.1, §3 (first line of `docs_check`) and §4.

## Decisions that apply

- **D06**: "New preference `docs.depth`: `basic`, `standard` (default), `extensive`… Every docs rule gains `minDepth`. `docs_check` drops rules above the resolved depth… The resolved depth is recorded on the Run… so a Run is judged by the depth it started with."
- **D21**: depth applies only while the Documentation module is effective.
- **D17**: nothing here blocks work. This brief changes what is listed, not whether anything is blocked.

## Contracts

```ts
// sdk/src/docs-rules.ts
export interface DocsRule { …; minDepth: DocsDepth }

// sdk/src/docs-requirements.ts
export interface ResolveDocsRequirementsInput { …; depth: DocsDepth }
```

`docs.depth` is defined exactly as `guidance/agent-text.md` §1 states. Do not add `docs.gate` (Phase 5).

## Steps

1. **Preference.** Add the group `docs` (label `Documentation`) and the `docs.depth` definition.
2. **Rules.** Add `minDepth` to every rule: `standard` for every existing entry of `DOCS_RULES`; `basic` for `DOCS_STATE_RULES.containerOverview` and `.featureIssue`. Add the rules `ui-surface`, `permissions` and `runbook` from `guidance/agent-text.md` §4 with `minDepth: 'extensive'`, tier `behaviour`, and the paths given there. Place `permissions` directly before `business-rule` and remove `permissions?|` from the `business-rule` pattern. Place `ui-surface` directly before `component`, and `runbook` directly before `config`. Add the state rule `packageQuickstart` to `DOCS_STATE_RULES`.
3. **Resolver.** `resolveDocsRequirements` skips a rule when `docsDepthRank(rule.minDepth) > docsDepthRank(input.depth)`; the path then falls through to the next matching rule. A `library-sdk` container that has at least one `sdk-resource` page and no `quickstart` page gets the `packageQuickstart` requirement at depth `extensive`. Add `ui-surface`, `permissions`, `runbook` and `quickstart` to every kind-keyed table in this file.
4. **Callers.** `checkUnits` and `briefDocsRequirements` read the effective `docs.depth` for the project and pass it. `evaluateRunDocs` uses the depth in the Run's preference snapshot, and falls back to the effective preference when the snapshot has none. Add `docs.depth` to the snapshotted keys.
5. **Templates by depth.** Where `checkUnits` attaches `compactDocsTemplate(kind)` to a requirement, pass the depth.
6. **Result.** The text result of `docs_check` in `mcp/src/docs-unit-tools.ts` starts with the line `Depth: {depth}.` on its own line. The API result carries `depth`.
7. **Guide.** Not in this brief: the guide section "How much to write" is installed by Phase 12, which owns `sdk/src/guidance/seed.ts` in Wave 2.

## Tests

- `sdk/src/docs-requirements.test.ts`: for the changed paths `src/app/invoices/page.tsx`, `src/server/routes/invoices.ts`, `src/lib/late-fees.ts`, in a `web-app` container:
  - `basic`: no requirement from a path rule;
  - `standard`: `endpoint` for the route, `business-rule` for `late-fees.ts`, and no `ui-surface`;
  - `extensive`: those two, plus `ui-surface` for `page.tsx`.
- A file named `permissions.ts` gives a `permissions` requirement at `extensive` and no requirement at `standard`.
- `sdk/src/preferences/catalog.test.ts`: `docs.depth` defaults to `standard`, is enforced and agent-visible.
- API: `checkUnits` for a project whose preference is `basic` returns `depth: 'basic'` and no path requirement.

## Verification

```bash
pnpm --filter @876/projects exec vitest run src/docs-requirements.test.ts src/preferences
pnpm --filter @876/projects-api exec vitest run src/modules/docs
pnpm --filter @876/projects-mcp exec vitest run src/docs-unit-tools.test.ts
cd /root/projects/876-projects/mcp && NODE_OPTIONS=--max-old-space-size=2400 node ../node_modules/typescript/bin/tsc --noEmit
```

## Report

`plans/progressive-documentation-standard/reports/03-depth-preference-and-rules-report.md`.
