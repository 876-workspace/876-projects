# Phase 9a: Attribution API (execution changes, commits, attribution read)

Size: M. Worker: Gemini (agy2). Parent: `briefs/09-attribution-and-run-naming.md`, sections "Schema", "Execution changes", "Commits" and "Attribution read". Depends on nothing.

## Goal

The API records which files each agent Execution changed and which files each commit touched, and answers attribution queries by path or by Execution. Proven by the API tests below.

## Context

- `apps/api/prisma/schema/software.prisma` ~149–185: `RepositoryChange`, `RepositoryChangedPath`.
- `apps/api/src/modules/software/software.service.ts` ~127: `recordObservedRunChange`, **the pattern to follow**. `software.repository.ts` ~800–860: `withTransaction`, `findTransactionRepositoryChange`, `createRepositoryChangeWithPaths`, `confirmRepositoryChangeObservation`, `listRunRepositoryChanges`.
- Executions: `repository.retrieveExecution(tenantId, executionId)` in `apps/api/src/modules/delivery/delivery.repository.ts` returns a row with `runId, role, harnessKey, modelKey, rawModelIdentifier, reasoningEffort, briefId, startedAt, endedAt` (check the exact field names in the Prisma `Execution` model, `delivery.prisma` ~401).
- Runs: `resolveRun(tenantId, runId)` (used in delivery services). It has `projectId` and `title`.
- `ProjectRepository` (`delivery.prisma` ~29): links `projectId` and `repositoryId`.
- Delivery routes use `[requireInternalKey, requireModules('delivery')]` (`apps/api/src/modules/delivery/delivery.routes.ts`).
- Latest migration folder: check with `ls apps/api/prisma/migrations | tail -3`. Use `20261109150000_repository_change_execution` unless something later exists; if it does, use a later timestamp and say so.

## Scope

You may change only: `apps/api/prisma/schema/software.prisma` (`RepositoryChange` only), the new migration, `apps/api/src/modules/software/software.service.ts`, `software.repository.ts`, `apps/api/src/modules/software/index.ts` (exports), `apps/api/src/modules/delivery/delivery.attribution.ts` (new), `delivery.routes.ts`, `delivery.controller.ts`, `sdk/src/types.ts` (attribution schemas), `sdk/src/resources/delivery.ts` (three methods), and tests.

## Steps

1. **Schema.** Add to `RepositoryChange`: `executionId String? @map("execution_id")` and `@@index([tenantId, executionId])`. Migration:

```sql
ALTER TABLE "projects_repository_changes" ADD COLUMN "execution_id" TEXT;
CREATE INDEX "projects_repository_changes_tenant_id_execution_id_idx"
  ON "projects_repository_changes"("tenant_id", "execution_id");
```

   Run `pnpm --filter @876/projects-api generate`.
2. **Remote URL normalization** (in `delivery.attribution.ts`):

```ts
export function normalizeRemoteUrl(url: string): string {
  let value = url.trim().replace(/\.git$/i, '').replace(/\/+$/, '')
  const ssh = /^[\w.-]+@([^:]+):(.+)$/.exec(value)
  if (ssh) value = `${ssh[1]}/${ssh[2]}`
  value = value.replace(/^[a-z+]+:\/\//i, '').replace(/^[^@/]+@/, '')
  const [host, ...rest] = value.split('/')
  return [host!.toLowerCase(), ...rest].join('/')
}
```

3. **Repository resolution** `resolveChangeRepository(tenantId, projectId, input: { repositoryId?: string; remoteUrl?: string })`:
   1. `repositoryId` given and in the tenant → it;
   2. `remoteUrl` given → the tenant repository whose `normalizeRemoteUrl(url)` equals `normalizeRemoteUrl(remoteUrl)`. Load the tenant's repositories that have a `url` and compare in memory;
   3. exactly one `ProjectRepository` for `projectId` → that repository;
   4. otherwise `null`.
4. **Service** `recordExecutionChange(organizationId, executionId, body)`:
   1. Resolve the tenant and the execution (`projects/execution-not-found`), then the Run (for `projectId`).
   2. Resolve the repository. If none, return `{ data: { recorded: false }, error: null }`.
   3. `sourceRef = execution-diff:${executionId}`. In a transaction: if a change with that `sourceRef` exists, delete its paths and update `baseRevision`, `observedAt`, `truncated`; otherwise create it with `{ source: 'execution-diff', runId, executionId, repositoryId, baseRevision, headRevision: null, truncated }`.
   4. Insert the paths (cap at 2000; `truncated = body.paths.length > 2000 || body.truncated === true`).
   5. Return `{ recorded: true, changeId }`.

   Body schema: `z.strictObject({ repositoryId: z.string().min(1).optional(), remoteUrl: z.string().min(1).max(2000).optional(), baseRevision: z.string().min(1).max(100).nullable(), truncated: z.boolean().optional(), paths: z.array(z.strictObject({ path: z.string().min(1).max(1000), status: z.enum(['added', 'modified', 'deleted', 'renamed']) })).max(5000) })`.
5. **Service** `recordCommit(organizationId, runId, body)`:
   - resolve the Run and the repository (same rule);
   - `sourceRef = commit:${repositoryId}:${sha}`;
   - if it exists, confirm the observation (existing helper) and return it; otherwise create `{ source: 'commit', runId, executionId: null, headRevision: sha, baseRevision: parentSha ?? null, observedAt: committedAt }` with its paths;
   - the body schema adds `sha` (7–64 hex characters), `parentSha?` and `committedAt` (int seconds), and `oldPath?` on each path.
6. **Attribution read** `getAttribution(organizationId, query)`. The query schema is either `{ repositoryId, path, limit? (1–200, default 50) }` or `{ executionId }` (refine: exactly one form).
   - **By path**: load `RepositoryChangedPath` rows with `{ tenantId, repositoryId, path }` and their change (`include: { change: true }`), newest `observedAt` first, up to `limit`.
     - For `execution-diff` changes, load the execution (fields in Context), its Brief (`id, key, title`) and its Run (`id, title`).
     - For each execution item, `commits` = the `commit` changes on the same `runId` with a path row for the same path and `observedAt` ≥ the execution change's `observedAt`, as `{ sha: headRevision, committedAt: observedAt }`.
     - Return `{ items: [{ kind: 'execution' | 'commit', observedAt, status, path, execution?, brief?, run?, commit? , commits? }] }`.
   - **By execution**: the `execution-diff` change for that execution, its paths, the execution identity, and the commits on the same Run touching any of its paths after its `observedAt`.
7. **Routes** (delivery middleware pair):
   - `POST /delivery/executions/:executionId/changes` → `recordExecutionChange` (201 when recorded, 200 with `recorded: false`);
   - `POST /delivery/runs/:runId/commits` → `recordCommit`;
   - `GET /delivery/attribution` → `getAttribution`.
8. **SDK.** Add zod schemas for the three responses (`executionChangeResultSchema`, `commitRecordSchema`, `attributionSchema`), and the resource methods `delivery.attribution.recordExecutionChange(org, executionId, body)`, `delivery.attribution.recordCommit(org, runId, body)` and `delivery.attribution.get(org, query)`, following the existing `request(...)` style.

## Tests to write

1. `normalizeRemoteUrl`: `git@github.com:Org/Repo.git`, `https://github.com/Org/Repo` and `ssh://git@GitHub.com/Org/Repo.git` all give `github.com/Org/Repo`.
2. Execution change: recorded with the repository from `remoteUrl`; a repeat replaces paths and keeps one change; no repository gives `recorded: false`; more than 2000 paths gives `truncated: true` and 2000 rows.
3. Commit: recorded once and idempotent.
4. Attribution by path: execution A's change on `src/x.ts` plus a later commit on the same Run gives one execution item with the commit in `commits`, plus one commit item. Execution identity fields are present.
5. Attribution by execution: lists paths and commits.
6. A delivery-db integration test for the migration and the execution index (extend an existing delivery-db file or add one, matching the config include pattern).

## Done when

- `pnpm --filter @876/projects-api generate` exits 0. Observed.
- `pnpm --filter @876/projects-api exec vitest run src/modules/delivery/delivery.attribution.test.ts src/modules/software` passes. Observed.
- Delivery-db passes, or could not run here.

## Not in this brief

Daemon and CLI (09b). MCP and Run titles (09c). UI (Phase 12).

## Report

`plans/preferences-and-planning-records/reports/09a-attribution-api-report.md`.
