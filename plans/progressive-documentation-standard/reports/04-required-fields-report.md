# Phase 4 Report: Check Required Fields for the Chosen Depth

## Confirm First Findings

1. **Where a published unit's `fields` are stored and how `evaluateRequirements` can read them**:
   - In `writeBatch` (`apps/api/src/modules/docs/docs.units.repository.ts`), `unit.fields` is serialized as a fenced JSON block (`'```json\n' + JSON.stringify(unit.fields, null, 2) + '\n```'`) in the `DocsSection` row with `key: 'fields'` (`title: 'Structured fields'`, column `bodyMarkdown`) on `DocsPage` (and on the latest pending `DocsRevisionSection` when `docs.approval` is `on` and a revision is `state: 'draft', awaitingApproval: true`).
   - `parseFieldsMarkdown` (`apps/api/src/modules/docs/docs.catalog.ts`) parses that fenced JSON block into `Record<string, unknown>` without throwing.
   - `checkState` (`apps/api/src/modules/docs/docs.units.repository.ts`) and `evaluateRunDocs` (`apps/api/src/modules/docs/docs.reconcile.ts`) already query `docsPage.findMany` for the Project's unit pages. By selecting `sections: { where: { key: 'fields' }, select: { bodyMarkdown: true } }` (and pending approval revision `fields` in `checkState`) on that existing query and parsing with `parseFieldsMarkdown`, `evaluateRequirements` receives `page.fields` without adding a second query path.

2. **The shape `writeUnits` (`apps/api/src/modules/docs/docs.units.ts`) returns per unit**:
   - Prior to Phase 4, `docsWriteUnitsResultSchema` (`sdk/src/types/docs-units.ts`) returned:
     ```ts
     {
       approvalEnabled?: boolean
       errors: Array<{ unitKey: string; code: string; message: string; httpStatus: number }>
       published: Array<{
         unitKey: string
         pageId: string
         status: 'stub' | 'draft' | 'verified' | 'stale' | 'awaiting-approval'
       }>
       replayed: boolean
     }
     ```
   - Extended in Phase 4 with optional top-level `depth: DocsDepth` and per-unit `missingFields: string[]` and `warnings: DocsUnitWarning[]` (`{ section: string; kind: 'placeholder' | 'change-note' | 'thin-quickstart'; phrase?: string }[]`).

## Changes Made

### 1. SDK (`sdk/src/docs-templates.ts`, `sdk/src/docs-rules.ts`, `sdk/src/types/docs-units.ts`, `sdk/src/project-reads.ts`)
- Added `DOCS_CHANGE_NOTE_PHRASES`, `isDocsPlaceholder(value)`, and `missingDocsFields(kind, fields, depth)` in `sdk/src/docs-templates.ts` (D07, D34):
  - Filters `DOCS_TEMPLATES[kind].fields` to `docsDepthRank(field.level) <= docsDepthRank(depth)` in template order.
  - Treats absent keys, `null`, `undefined`, whitespace-only strings, and `/^(?:unknown|n\/?a|tbd|todo)\.?$/i` as missing at all depths.
  - At `depth === 'extensive'`, treats placeholder values (`isDocsPlaceholder`, such as `"See fields."`) as missing while `standard` does not.
  - Accepts arrays (including `[]`, valid for `endpoint.permissions` on a public route) and objects as present.
- Added `incompleteFields` to `DOCS_MESSAGES` in `sdk/src/docs-rules.ts` from `guidance/agent-text.md` §4 (`"Page is missing fields required at depth {depth} ({n}). Fill them with docs_write."`).
- Updated `sdk/src/types/docs-units.ts` with `docsUnitWarningSchema`, `'incomplete'` in unit/requirement states, `missingFields` on requirements and published units, `warnings` on published units, and `depth` on `docsWriteUnitsResultSchema`.
- Added optional `needsRewriting: z.boolean().optional()` to `projectDocReadinessRowSchema` in `sdk/src/project-reads.ts`.

### 2. API (`apps/api/src/modules/docs/` & `apps/api/src/modules/projects/project-docs.service.ts`)
- **`docs.requirements.ts`**:
  - Extended `RequirementPage` with `fields?: Record<string, unknown>` and `EvaluatedRequirement` with `state?: 'missing' | 'stub' | 'stale' | 'incomplete' | 'ok'` and `missingFields?: string[]`.
  - Updated `evaluateRequirements` to check `missingDocsFields(kind, page.fields ?? {}, depth)` on matching fresh usable pages; when required fields are missing and no `no-impact` resolution applies, leaves the requirement `open` with `state: 'incomplete'` and `missingFields`.
- **`docs.content-contracts.ts`, `docs.unit-publication.repository.ts`, `docs.apply.ts`**:
  - Added `lintUnitWarnings` and `findDocsChangeNotePhrases` in `docs.content-contracts.ts` to detect D34 section warnings (`placeholder`, `change-note`, `thin-quickstart`) without rejecting `docs_write`.
  - Updated unit patch lint in `docs.unit-publication.repository.ts` and `docs.apply.ts` so empty unit sections produce `placeholder` warnings instead of blocking publication.
- **`docs.units.repository.ts`, `docs.units.ts`, `docs.reconcile.ts`**:
  - Selected the `fields` section in `checkState` (`docs.units.repository.ts`) and `evaluateRunDocs` (`docs.reconcile.ts`), parsed via `parseFieldsMarkdown`, and passed `fields` and `depth` to `evaluateRequirements`.
  - Updated `writeBatch` (`docs.units.repository.ts`) to resolve `docs.depth` alongside `docs.approval` and return `depth`, `missingFields`, and `warnings` on each published unit while still creating/updating the page.
- **`docs.reads.repository.ts`, `docs/index.ts`, `project-docs.service.ts`**:
  - Included page and latest revision sections in `listProjectUnitPages` and set `needsRewriting: true` on readiness rows when the current revision has D34 warnings.

### 3. MCP (`mcp/src/docs-unit-tools.ts`)
- Added `formatDocsWrite` to format `docs_write` output with missing-field lines (`{unitKey}: missing fields required at depth {depth}: {fields}. The requirement stays open until they are filled.`) and one line per D34 warning (`placeholder`, `change-note`, `thin-quickstart`) from `guidance/agent-text.md` §3.
- Updated `formatDocsCheck` to include `(incomplete: missing {fields})` on open requirements with `state === 'incomplete'`.

## Verification Commands and Observed Results

1. **SDK template and `missingDocsFields` tests**:
   ```text
   $ pnpm --filter @876/projects exec vitest run src/docs-templates.test.ts
   RUN  v4.1.11 /root/projects/876-projects/sdk
   Test Files  1 passed (1)
        Tests  115 passed (115)
     Duration  810ms
   ```

2. **API docs module tests (`--maxWorkers=2`)**:
   ```text
   $ pnpm --filter @876/projects-api exec vitest run src/modules/docs --maxWorkers=2
   RUN  v4.1.11 /root/projects/876-projects/apps/api
   Test Files  26 passed | 4 skipped (30)
        Tests  259 passed | 39 skipped (298)
     Duration  45.34s
   ```
   *(Note: The 4 DB integration test files in `src/modules/docs` are skipped because no live test database is configured in this environment.)*

3. **MCP `docs-unit-tools` tests**:
   ```text
   $ pnpm --filter @876/projects-mcp exec vitest run src/docs-unit-tools.test.ts
   RUN  v4.1.11 /root/projects/876-projects/mcp
   Test Files  1 passed (1)
        Tests  9 passed (9)
     Duration  4.72s
   ```

4. **Type-checks**:
   - Skipped per brief instructions due to host OOM limits.
