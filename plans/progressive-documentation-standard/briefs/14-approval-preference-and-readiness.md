---
size: medium
dependsOn: []
scopePaths:
  - sdk/src/preferences/catalog.ts
  - sdk/src/docs-readiness.ts
  - sdk/src/types/docs.ts
  - sdk/src/resources
  - sdk/package.json
  - sdk/public-exports.json
  - apps/api/prisma/schema/docs.prisma
  - apps/api/prisma/migrations
  - apps/api/src/modules/docs
  - apps/api/src/modules/projects/project-docs.service.ts
  - apps/api/src/modules/projects/project-progress.service.ts
  - apps/api/src/http/errors.ts
  - mcp/src/docs-unit-tools.ts
  - mcp/src/docs-tool-text.ts
  - src/features/projects/docs
  - src/app/(app)/projects/[projectId]/docs/maintain
  - src/app/api/projects/[projectId]/docs
forbiddenPaths:
  - src/features/docs/components/docs-data.tsx
---

# Phase 14: Approval preference and readiness

Size: M. Worker: **Sonnet, effort medium** (write path, data, permissions). Wave 0, first. Not split.

## Goal

A page written by an agent is current as soon as it is written, unless the organization turns on `docs.approval`; with approval on, new content waits until a person who maintains Docs approves it. Readiness everywhere uses four states with plain labels. PROJ's 26 written pages show as Up to date with the preference unset. Proven by the tests below.

## Confirm first (orchestrator, before launch)

- `publishBatch` in `apps/api/src/modules/docs/docs.unit-publication.repository.ts` (line ~170) and `writeBatch` in `docs.units.repository.ts` (line ~71): the exact place where a unit's revision is created as `published` and the page's `publishedRevisionId` is set. Write the line numbers here. This brief adds one branch there; it does not add a second write path.
- `DocsRevision` (`apps/api/prisma/schema/docs.prisma` line ~291): it has `state` (default `draft`), `runId`, `draftedByKind`, `draftedById`, `publishedAt`, and no column for who published. Confirm, and confirm that run drafts (`state = 'draft'`, `runId` set) are what `listDraftsForRun` in `docs.merge.repository.ts` promotes.
- `publishRevision` in `docs.revisions.repository.ts` (line ~159) and `publishDraft` in `docs.revisions.ts` (line ~216): what they need (publication boundary and evidence). Approval reuses them.
- How the API resolves a preference for a Project: `resolveForProject` in `apps/api/src/modules/preferences/preferences.service.ts` (line ~327). Write its signature here.
- How a person's `docs.maintain` permission is read in the API: `docs.teamspaces.routes.ts` line ~215 (`actor.permissions.includes('docs.maintain')`). The approve route uses the same actor resolution. The existing write routes use `docsAccess` (`requireInternalKey`, `requireModules('documentation')`, `docsTeamAuthorization()`), which is for agents and services.
- Every reader of readiness or "current" docs: `classifyUnitReadiness` and `toFriendlyDocReadiness` in `apps/api/src/modules/projects/project-docs.service.ts`; `DOCS_CURRENT_STATUS` in `project-progress.service.ts` (lines 74, 217, 478, 480); `docs.progress.ts`; the SDK types `DocReadinessState`, `DocReadinessFriendlyLabel` (find with `grep -rn "DocReadinessFriendlyLabel" sdk/src`). List them here.
- How a preference is locked at organization scope (the lock field the preferences module stores and the resolver honours) and that `scopes: organization, team, project` gives no personal scope. D29 relies on the existing lock; this brief adds no lock code.
- That `DocsSearchDocument` rows are written only when a revision is published (`docs.revisions.repository.ts` line ~399, `docs.generators.repository.ts`) and by the unit batch path. If the unit batch path indexes before publishing, step 3's approval-on branch must skip indexing until approval.
- The latest migration folder. Use the timestamp `20261114180000` unless a later folder exists; then use the next free minute.

## Context

- Today every written page is stored with `unitStatus: 'draft'` (`docs.units.repository.ts` line ~283) and nothing ever sets `verified` for it; readiness maps `draft` to "Under review" and progress counts only `verified` as current. PROJ shows "Current 0 · Under review 26".
- `unitStatus` means whether the page was checked against merged code (D02, D15). It must not decide readiness any more, except `stub` (not written) and `stale` (out of date).
- Text: `plans/progressive-documentation-standard/guidance/agent-text.md` §1 (`docs.approval`), §3 (`docs_write` result lines, approval errors), §6.2 (Coverage labels).

## Decisions that apply

- **D29**: "Approval and verification are separate facts… Off: a written page is published and current immediately… On: `docs_write` saves each page's new content as a revision awaiting approval. Readers keep seeing the previous published revision; a page that has none is not shown to readers. A person who holds `docs.maintain` approves it… Agents cannot approve. Merge reconciliation never publishes a revision that awaits approval… A documentation requirement closes when the page is written… `under-review`… removed outright."
- **D31**: Coverage lives in Maintain; this brief only changes the data and labels it shows. Phase 15 moves the table.

## Contracts

### SDK

- Preference `docs.approval` in `sdk/src/preferences/catalog.ts`, exactly as `guidance/agent-text.md` §1, in a new group `docs` with the group label `Documentation`. Follow the shape of `planning.completenessCheck`.
- New module `sdk/src/docs-readiness.ts` (subpath export `@876/projects/docs-readiness`):

```ts
export const DOCS_READINESS_STATES = ['current', 'needs-update', 'missing', 'awaiting-approval'] as const
export type DocsReadinessState = (typeof DOCS_READINESS_STATES)[number]
export const DOCS_READINESS_LABELS: Record<DocsReadinessState, string> = {
  current: 'Up to date',
  'needs-update': 'Out of date',
  missing: 'Not written',
  'awaiting-approval': 'Awaiting approval',
}
export function docsReadiness(page: {
  unitStatus: string | null
  hasPublishedContent: boolean
  awaitingApproval: boolean
}): DocsReadinessState
// awaitingApproval → 'awaiting-approval'; unitStatus 'stub' or null, or no published content → 'missing';
// 'stale' → 'needs-update'; otherwise 'current'.
```

- Replace `DocReadinessState` and `DocReadinessFriendlyLabel` everywhere with `DocsReadinessState` and `DOCS_READINESS_LABELS`. No alias.
- SDK resource method `docs.approve(org, projectId, pageRef, options?)` calling the route below, returning the page detail.

### Data

- Migration `<timestamp>_docs_approval`: add to `docs_revisions` the columns `awaiting_approval boolean not null default false` and `published_by_membership_id text null`. No backfill.

### API

- `docs_write` (`writeBatch` / `publishBatch`): resolve `docs.approval` for the Project once per batch.
  - `off`: unchanged publication. The result's text line is `Published {n} pages.`
  - `on`: each unit's revision is stored with `state = 'draft'`, `awaitingApproval = true`, `runId = null`; the page's `publishedRevisionId` and its live sections are not changed; a new page is created with no published revision. The result's text line is `Saved {n} pages for approval. Readers see them after someone who maintains Docs approves them in Maintain.` Each published entry in the result gets `status: 'awaiting-approval'`.
  - A second write to a page that already has a revision awaiting approval replaces that revision (discard it with the existing discard path, then create the new one) so a page has at most one.
- `POST /v1/organizations/:organizationId/projects/:projectId/docs/pages/:pageRef/approve`: requires a verified person with `docs.maintain` (error `projects/docs-approval-forbidden`); publishes the page's revision awaiting approval with `publishRevision`, sets `awaitingApproval = false` and `publishedByMembershipId`; returns the page detail. No revision awaiting approval: `projects/docs-approval-not-pending`. Error messages from `guidance/agent-text.md` §3.
- Merge reconciliation (`docs.merge.ts`, `listDraftsForRun`) excludes revisions with `awaitingApproval = true`.
- One readiness function: every reader listed under "Confirm first" calls `docsReadiness`. `DOCS_CURRENT_STATUS` is removed; "current" in project progress means `docsReadiness(...) === 'current'`.
- Page detail (`GET …/docs/pages/:pageRef`) gains `approval: { awaiting: boolean, since: number | null, approvedBy: { id: string, name: string } | null, approvedAt: number | null }`.
- Readiness read (`getProjectDocsReadiness`) returns `counts` keyed by the four states and rows with `readiness` and `readinessLabel`, plus `approvalEnabled: boolean` (the effective preference).
- `docs_check` requirements: unchanged. A page awaiting approval closes its requirement.

### MCP

- `docs_write` result text uses the two lines above. No new tool. Agents cannot approve.

### Web

- Maintain, page view (`src/app/(app)/projects/[projectId]/docs/maintain/pages/[...key]/page.tsx`): when `approval.awaiting`, show `Waiting for approval since {date}` and an `Approve` button for people with `docs.maintain`; after approval, `Approved by {name} on {date}`. Add a Next.js route handler under `src/app/api/projects/[projectId]/docs/` that calls the SDK method, following the existing handlers there.
- The readiness table (`src/features/projects/docs/project-docs-readiness.tsx`) uses the new states and labels: tabs `All`, `Up to date`, `Out of date`, `Not written`, and `Awaiting approval` only when `approvalEnabled`. Phase 15 moves and restyles the table; this brief changes only its data and labels.

## Steps

1. SDK: preference, `docs-readiness.ts`, exports, SDK method.
2. Migration and Prisma schema; run `pnpm --filter @876/projects-api generate`.
3. API: write path branch, approve route and controller, readiness function adoption, merge exclusion, page detail field, error codes.
4. MCP: result text.
5. Web: approve action and labels.
6. Tests (below).

## Tests

- SDK: `docsReadiness` for each of the six inputs: stub; null; no published content; stale; draft with content; verified with content; awaiting approval overrides all.
- API, approval off (default): a `docs_write` of two units publishes both; readiness of both is `current` while `unitStatus` is `draft`; project progress counts them current.
- API, approval on: a `docs_write` creates revisions with `awaitingApproval`; the reader's page detail still returns the previous content; a new page has no published revision; readiness is `awaiting-approval`; `docs_check` treats the requirement as closed.
- API: a second write while one awaits approval leaves exactly one revision awaiting approval.
- API: approve by a person with `docs.maintain` publishes and records the person; approve by an agent token or a person without the permission returns `projects/docs-approval-forbidden`; approve with nothing pending returns `projects/docs-approval-not-pending`.
- API: post-merge reconciliation does not promote a revision awaiting approval.
- API: with approval on, search does not return text that exists only in a revision awaiting approval; after approval it does.
- Web: the Coverage tabs hide `Awaiting approval` when approval is off; the approve button renders only for `docs.maintain`.

## Verification

```bash
pnpm --filter @876/projects exec vitest run src/docs-readiness.test.ts src/preferences
pnpm --filter @876/projects-api exec vitest run src/modules/docs src/modules/projects
pnpm --filter @876/projects-mcp exec vitest run src/docs-unit-tools.test.ts
pnpm exec vitest run src/features/projects/docs
cd mcp && NODE_OPTIONS=--max-old-space-size=2400 node ../node_modules/typescript/bin/tsc --noEmit
grep -rn "under-review\|Under review\|DOCS_CURRENT_STATUS\|DocReadinessFriendlyLabel" apps sdk/src src mcp/src --include=*.ts --include=*.tsx
```

The last command prints nothing. DB integration tests run against `876-projects-issues-test-postgres` only; if it is not running, record "could not run here".

## Report

`plans/progressive-documentation-standard/reports/14-approval-preference-and-readiness-report.md`.

## Confirmed by the orchestrator (2026-11-14, base `b976a6ce`)

- `publishBatch` is at `docs.unit-publication.repository.ts:170`; `writeBatch` at `docs.units.repository.ts:71`; the page is written with `unitStatus: 'draft'` at line 283 (and `'stub'` at 192).
- `DocsRevision` is at `docs.prisma:291`: `state` defaults to `draft`, and there is no column for who published.
- `resolveForProject` is at `preferences.service.ts:327`.
- Readers of the old readiness types: `project-progress.service.ts`, `project-docs.service.ts`, `sdk/src/project-reads.ts`, `src/features/projects/docs/project-docs-readiness.tsx` (ignore `apps/api/dist`).
- Latest migration is `20261114000000_plan_documents`; use `20261114180000_docs_approval`.
