# Phase 9: Attribution of files and commits, and descriptive Run titles

Size: M (child briefs 09a–09c). Wave 2. Depends on nothing beyond `main`.

## Goal

876 can answer "which agent and model changed this file, under which Brief, Run and commit?" and "which files did this agent session change?". Runs are always named after their outcome, never "Run 1" (D16).

## Context (verified 2026-11-09)

- `RepositoryChange` (`apps/api/prisma/schema/software.prisma` ~149):
  - columns `id, tenantId, repositoryId, source, runId?, baseRevision?, headRevision?, sourceRef (unique per tenant), truncated, observedAt, invalidatedAt?`;
  - child `RepositoryChangedPath { id, tenantId, changeId, repositoryId, path, oldPath?, status, observedAt }`;
  - id prefixes `repositoryChange: 'repchg_'`, `repositoryChangedPath: 'repchp_'`.
  - Today only GitHub PR observations write them: `recordObservedRunChange(tenantId, runId, repositoryId, observation)` (`apps/api/src/modules/software/software.service.ts` ~127), which uses `repository.withTransaction`, `findTransactionRepositoryChange(tx, tenantId, sourceRef)` and `createRepositoryChangeWithPaths(tx, change, paths)`.
- `Repository` (`delivery.prisma` ~1): `id, tenantId, name, url?, providerKey?, defaultBranch?`. `ProjectRepository` links projects to repositories.
- Daemon exit (`cli/src/daemon/engine.ts` `finalize(entry)` ~595):
  - computes `changes: Changes | null` = `changesSince(entry.baseline)` (`cli/src/daemon/baseline.ts`: `Changes = { paths: string[]; diffStat }`; `Baseline = { root, head, dirty }`);
  - enqueues outbox operations (`report`, `runtime-update`, `end-session`).
- Outbox kinds: `cli/src/daemon/outbox.ts` (union at ~9). Delivery: `cli/src/daemon/api.ts` `deliver(op)` (~106), which maps kinds to `DAEMON_ENDPOINTS` (`sdk/src/agent-daemon/http-api.ts` ~38).
- Runs: `createRun(organizationId, issueRef, body)` (`apps/api/src/modules/delivery/delivery.service.ts` ~450). `Run.title` is required in the schema. The MCP `runs_create` `title` parameter is described as `'Run title.'` (`mcp/src/schemas.ts` ~2218). `Run.number` counts per Issue.
- CLI top-level groups are dispatched in `cli/src/cli.ts` (~800–890, `if (group === 'delegate')` …).

## Decisions that apply

- D16:
  - "Phase 09 adds `RepositoryChange.executionId`. The daemon posts each Execution's diff against its baseline. A commit is recorded as a `RepositoryChange` with `headRevision` and links to the Executions whose paths it contains."
  - "Git commits carry no AI attribution lines; the attribution lives in 876."
  - "Run titles are required and descriptive."

## Target behaviour

- **Schema** (09a): `RepositoryChange.executionId String?` + index `(tenantId, executionId)`. Sources: `github-pr` (existing), `execution-diff`, `commit`.
- **Execution changes** (09a): `POST /delivery/executions/:executionId/changes`, body `{ remoteUrl?: string, repositoryId?: string, baseRevision: string | null, paths: { path, status }[] (≤ 2000) }`.
  - Repository resolution, in order: `repositoryId`; a tenant repository whose `url` matches `remoteUrl` after normalization (strip `.git`, scheme, `git@host:` → `host/`, lowercase host); the only repository linked to the Run's project. Otherwise 204 with no write.
  - Idempotent by `sourceRef = execution-diff:<executionId>`: a repeat replaces the paths.
  - `runId` = the execution's Run. `truncated` = more than 2000 paths were sent (the daemon caps the list).
- **Commits** (09a): `POST /delivery/runs/:runId/commits`, body `{ sha, parentSha?, remoteUrl?, repositoryId?, committedAt: number, paths: { path, status, oldPath? }[] }`. Source `commit`, `sourceRef commit:<repositoryId>:<sha>`, `headRevision sha`, `baseRevision parentSha`, `executionId` null. Idempotent.
- **Attribution read** (09a): `GET /delivery/attribution?repositoryId&path&limit` and `GET /delivery/attribution?executionId`.
  - By path: newest first, every `execution-diff` change touching the path, with execution `{ id, role, harnessKey, modelKey, rawModelIdentifier, reasoningEffort, briefId, runId, startedAt, endedAt }`, Brief `{ id, key, title }`, Run `{ id, title }`; plus every `commit` change touching the path, with `{ sha, committedAt }`. Each execution item also carries `commits`: the commits on the same Run touching the same path observed after the execution's change.
  - By execution: its changed paths plus those commits.
- **Daemon** (09b): `finalize` enqueues a `changes` outbox operation whenever `changes` is non-null and the entry has an `executionId`, **whether or not a report exists**. Body: `{ remoteUrl: <git remote get-url origin in baseline.root, or omitted>, baseRevision: baseline.head, paths: changes.paths.slice(0, 2000).map((p) => ({ path: p, status: 'modified' })) }`. `DAEMON_ENDPOINTS.changes(executionId)` is added.
- **CLI** (09b): `eight76 commits record [<sha>] --run <runId>` reads `git show --name-status --format=%H%n%P%n%ct <sha>` (default `HEAD`) and posts to the commits route. It prints one line (`runtime-text` §11).
- **MCP and Runs** (09c):
  - `code_attribution_get` (text in `guidance/tools.md` §Phase 09) with output lines per `runtime-text` §11.
  - `runs_create` description and `title` description replaced.
  - API `createRun` rejects titles matching `/^run\s*#?\s*\d+$/i` (and blank titles) with `projects/run-title-required`.

## Agent-facing text

`guidance/tools.md` §Phase 09; `guidance/errors.md` row 09; `guidance/runtime-text.md` §11 (attribution lines, the commits CLI line).

## Child briefs

| Brief | What                                                                   | Worker |
| ----- | ---------------------------------------------------------------------- | ------ |
| 09a   | Schema `executionId`, execution changes, commits, attribution read API | Gemini |
| 09b   | Daemon `changes` outbox op, endpoint, `eight76 commits record`         | Gemini |
| 09c   | MCP `code_attribution_get`, `runs_create` texts, Run title rule        | Gemini |

## Done when (phase)

Child briefs accepted. A scripted check passes:
1. Create an execution change for execution A on `src/x.ts`.
2. Record a commit touching `src/x.ts` on the same Run.
3. `GET /delivery/attribution?repositoryId=…&path=src/x.ts` returns A with its model and the commit.

UI for Run titles and attribution is Phase 12.
