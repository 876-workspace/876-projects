# 17a: Review Domain Ownership Map

Ownership audit for Execution Reviews, Review Findings, and Corrections across the 876 Projects codebase to support child briefs 17b through 17h.

---

## 1. `RunTask` Columns, Validation, and Filtering of `taskClass`

- **File Path**: `apps/api/prisma/schema/delivery.prisma`
- **Exported Name**: `model RunTask` in `apps/api/prisma/schema/delivery.prisma`; `TASK_CLASSES`, `taskClassSchema`, `TaskClass`, `DEFAULT_TASK_CLASS`, `SEMANTIC_TASK_CLASSES`, `isSemanticTaskClass` in `sdk/src/work-structure.ts`.
- **Line of Evidence**:
  - `apps/api/prisma/schema/delivery.prisma:242`: `taskClass String? @map("task_class")`
  - `sdk/src/work-structure.ts:42`: `export const TASK_CLASSES = ['work', 'verification', 'integration', 'system'] as const`

### Columns Present on `RunTask`

1. `id` (`String @id`)
2. `tenantId` (`String @map("tenant_id")`)
3. `projectId` (`String @map("project_id")`)
4. `issueId` (`String @map("issue_id")`)
5. `planId` (`String? @map("plan_id")`)
6. `goalKey` (`String? @map("goal_key")`)
7. `parentTaskId` (`String? @map("parent_task_id")`)
8. `key` (`String?`)
9. `title` (`String`)
10. `description` (`String @default("")`)
11. `content` (`String?`)
12. `activeForm` (`String? @map("active_form")`)
13. `taskClass` (`String? @map("task_class")`)
14. `status` (`String @default("pending")`)
15. `position` (`Int @default(0)`)
16. `priority` (`String @default("none")`)
17. `origin` (`String @default("projects")`)
18. `sourceRef` (`String? @map("source_ref")`)
19. `createdByUserId` (`String? @map("created_by_user_id")`)
20. `createdByExecutionId` (`String? @map("created_by_execution_id")`)
21. `assignedExecutionId` (`String? @map("assigned_execution_id")`)
22. `blockingReason` (`String? @map("blocking_reason")`)
23. `startedAt` (`BigInt? @map("started_at")`)
24. `completedAt` (`BigInt? @map("completed_at")`)
25. `canceledAt` (`BigInt? @map("canceled_at")`)
26. `revision` (`Int @default(1)`)
27. `createdAt` (`BigInt @map("created_at")`)
28. `updatedAt` (`BigInt @map("updated_at")`)

### Validation of `taskClass`

- `sdk/src/work-structure.ts:42-49`: `TASK_CLASSES = ['work', 'verification', 'integration', 'system'] as const`; `taskClassSchema = z.enum(TASK_CLASSES)`.
- `apps/api/src/modules/run-tasks/run-task.schemas.ts:28`: `taskClass: taskClassSchema.nullable().optional()`.
- `mcp/src/schemas.ts:2523`: `taskClass: taskClassSchema`.

### Code Paths Filtering on `taskClass`

1. `sdk/src/work-structure.ts:60-65`: `isSemanticTaskClass(taskClass)` checks whether `taskClass` is in `SEMANTIC_TASK_CLASSES = ['work', 'verification', 'integration']`.
2. `sdk/src/issue-delivery-projection.ts:332-334`: `input.tasks.filter((task) => isSemanticTaskClass(task.taskClass))` counts semantic tasks for projection.
3. `sdk/src/work-structure.ts:438-446`: `selectLiveHeadline` filters active tasks with `isSemanticTaskClass(task.taskClass)`.
4. `apps/api/src/modules/delivery/delivery.repository.ts:490`: in `getCompletionRequirements`, `task: { OR: [{ taskClass: null }, { taskClass: { not: 'system' } }] }`.
5. `apps/api/src/modules/delivery/delivery.readiness-repository.ts:64`: in `resolveFinalizationReadiness`, filters `attempt.task.taskClass !== 'system'`.
6. `apps/api/src/modules/delivery/delivery.finalization-repository.ts:262`: in `withRunCompletionWrite`, filters `taskAttempts.filter((task) => task.task.taskClass !== 'system')`.
7. `apps/api/src/modules/delivery/delivery.recovery-repository.ts:78`: SQL `COALESCE(t.task_class, 'work') <> 'system'` in calculating `open_tasks`.
8. `src/features/delivery/components/run-detail-data.tsx:316`: `task.taskClass !== 'system' &&` counts toward completion.
9. `sdk/src/work-lints.ts:159`: defaults null `taskClass` to `'work'`.

### Places Treating Unknown Class `correction` Wrongly

- **Validation**: `taskClassSchema` in `sdk/src/work-structure.ts:48` and `apps/api/src/modules/run-tasks/run-task.schemas.ts:28` rejects `taskClass: 'correction'` with a Zod error on task creation or update.
- **Progress & Projection**: `sdk/src/issue-delivery-projection.ts:333` excludes `correction` from `semanticTasks` because `'correction'` is absent from `SEMANTIC_TASK_CLASSES`. Correction tasks do not count towards `semanticTasksPending` or `semanticTasksCompleted`.
- **Live Headline**: `sdk/src/work-structure.ts:442` skips in-progress tasks of class `correction` because `isSemanticTaskClass` returns `false`.
- **Readiness & Finalization**: `apps/api/src/modules/delivery/delivery.readiness-repository.ts:64` and `delivery.finalization-repository.ts:262` filter `task.taskClass !== 'system'`. Because `correction !== 'system'`, pending correction tasks are treated as uncompleted work and block completion/finalization.
- **Recovery SQL**: `apps/api/src/modules/delivery/delivery.recovery-repository.ts:78` evaluates `COALESCE(t.task_class, 'work') <> 'system'`, so open attempts on a `correction` task count as `open_tasks`.

---

## 2. `RunTaskAttempt` Columns, Creators, and Execution Linking

- **File Path**: `apps/api/prisma/schema/delivery.prisma`, `apps/api/src/modules/run-tasks/run-task.attempt.repository.ts`, `apps/api/src/modules/agent-sessions/agent-session.service.ts`
- **Exported Name**: `model RunTaskAttempt` in `apps/api/prisma/schema/delivery.prisma`; `writeTaskAttempt` in `apps/api/src/modules/run-tasks/run-task.attempt.repository.ts`.
- **Line of Evidence**:
  - `apps/api/prisma/schema/delivery.prisma:279`: `model RunTaskAttempt {`
  - `apps/api/src/modules/run-tasks/run-task.attempt.repository.ts:50`: `export async function writeTaskAttempt(tx: Prisma.TransactionClient, params: AttemptWrite)`

### Columns Present on `RunTaskAttempt`

1. `id` (`String @id`)
2. `tenantId` (`String @map("tenant_id")`)
3. `taskId` (`String @map("task_id")`)
4. `runId` (`String @map("run_id")`)
5. `executionId` (`String? @map("execution_id")`)
6. `sourceRef` (`String? @map("source_ref")`)
7. `attemptNumber` (`Int @default(1) @map("attempt_number")`)
8. `status` (`String @default("pending")`)
9. `startedAt` (`BigInt? @map("started_at")`)
10. `completedAt` (`BigInt? @map("completed_at")`)
11. `failureReason` (`String? @map("failure_reason")`)
12. `createdAt` (`BigInt @map("created_at")`)
13. `updatedAt` (`BigInt @map("updated_at")`)

### Who Creates Attempts

1. `writeTaskAttempt` in `apps/api/src/modules/run-tasks/run-task.attempt.repository.ts:103`: locks run and task, computes next `attemptNumber = (current?.attemptNumber ?? 0) + 1`, generates ID via `generateId('runTaskAttempt')`, inserts row, and updates `touchExecutionActivity`.
2. `startAgentSession` in `apps/api/src/modules/agent-sessions/agent-session.service.ts:1035`: batch inserts initial attempts with `attemptNumber: 1` when tasks are declared during session start.

### How an Execution is Linked to a Task

1. Direct FK: `Execution.taskId` (`apps/api/prisma/schema/delivery.prisma:490`) references `RunTask.id` via relation `task RunTask? @relation("TaskWorkers", fields: [taskId], references: [id], onDelete: SetNull)`.
2. Attempt FK: `RunTaskAttempt.executionId` (`delivery.prisma:284`) references `Execution.id` via relation `execution Execution? @relation(fields: [executionId], references: [id], onDelete: SetNull)`.
3. Task reverse pointers: `RunTask.assignedExecutionId` (`delivery.prisma:250`) and `RunTask.createdByExecutionId` (`delivery.prisma:249`).

---

## 3. `Verification` Columns, `evidenceProvenance` Values, and Services

- **File Path**: `apps/api/prisma/schema/delivery.prisma`, `apps/api/src/modules/delivery/delivery.execution-service.ts`, `sdk/src/runtime/trust.ts`
- **Exported Name**: `model Verification` in `apps/api/prisma/schema/delivery.prisma`; `createCheck` and `updateCheck` in `apps/api/src/modules/delivery/delivery.execution-service.ts`; `evidenceProvenanceSchema` in `sdk/src/runtime/trust.ts`.
- **Line of Evidence**:
  - `apps/api/prisma/schema/delivery.prisma:900`: `model Verification {`
  - `apps/api/src/modules/delivery/delivery.execution-service.ts:1023`: `export async function createCheck(organizationId: string, runId: string, body: CreateCheckBody)`
  - `apps/api/src/modules/delivery/delivery.execution-service.ts:1135`: `export async function updateCheck(organizationId: string, checkId: string, body: UpdateCheckBody)`
  - `sdk/src/runtime/trust.ts:29`: `export const evidenceProvenanceSchema = z.union([runtimeOnlyProvenanceSchema, semanticCapableProvenanceSchema])`

### Columns Present on `Verification`

1. `id` (`String @id`)
2. `tenantId` (`String @map("tenant_id")`)
3. `runId` (`String @map("run_id")`)
4. `stepId` (`String? @map("step_id")`)
5. `briefId` (`String? @map("brief_id")`)
6. `executionId` (`String? @map("execution_id")`)
7. `name` (`String`)
8. `kind` (`String`)
9. `level` (`String @default("worker")`)
10. `command` (`String @default("")`)
11. `status` (`String @default("pending")`)
12. `summary` (`String @default("")`)
13. `testCount` (`Int? @map("test_count")`)
14. `failureCount` (`Int? @map("failure_count")`)
15. `durationMs` (`Int? @map("duration_ms")`)
16. `externalUrl` (`String? @map("external_url")`)
17. `verifiedAt` (`BigInt? @map("verified_at")`)
18. `evidenceProvenance` (`String? @map("evidence_provenance")`)
19. `createdAt` (`BigInt @map("created_at")`)
20. `updatedAt` (`BigInt @map("updated_at")`)

### `evidenceProvenance` Values

- `runtimeOnlyProvenanceSchema` (`sdk/src/runtime/trust.ts:9`): `'otlp'`, `'hook'`, `'native-log'`, `'log'`, `'plugin'`, `'process'`.
- `semanticCapableProvenanceSchema` (`sdk/src/runtime/trust.ts:19`): `'manual'`, `'mcp'`, `'derived'`, `'import'`.
- Provider external constant: `EXTERNAL_EVIDENCE_PROVENANCE = 'external'` (`sdk/src/runtime/trust.ts:63`) used for GitHub check rollups (read-only; rejected by `assertSemanticGateProvenance`).

### Create and Update Services

- Create service: `createCheck` in `apps/api/src/modules/delivery/delivery.execution-service.ts:1023` (persisted via `repository.createCheck` in `apps/api/src/modules/delivery/delivery.repository.ts:2898`).
- Update service: `updateCheck` in `apps/api/src/modules/delivery/delivery.execution-service.ts:1135` (persisted via `repository.updateCheck` in `apps/api/src/modules/delivery/delivery.repository.ts:2919`).

---

## 4. `ExecutionReport` and the Report Service

- **File Path**: `apps/api/prisma/schema/delivery.prisma`, `apps/api/src/modules/delivery/delivery.report-service.ts`, `apps/api/src/modules/delivery/delivery.report-repository.ts`
- **Exported Name**: `model ExecutionReport` in `apps/api/prisma/schema/delivery.prisma`; `createExecutionReport` in `apps/api/src/modules/delivery/delivery.report-service.ts`; `withReportWrite` in `apps/api/src/modules/delivery/delivery.report-repository.ts`.
- **Line of Evidence**:
  - `apps/api/prisma/schema/delivery.prisma:832`: `model ExecutionReport {`
  - `apps/api/src/modules/delivery/delivery.report-service.ts:169`: `export async function createExecutionReport(organizationId: string, executionId: string, body: CreateExecutionReportBody)`
  - `apps/api/src/modules/delivery/delivery.report-service.ts:149`: `function sameSubmission(row: repository.ExecutionReportRow, body: CreateExecutionReportBody, kind: ExecutionReportKind)`

### How a Report is Tied to an Execution

- `ExecutionReport.executionId` foreign key referencing `Execution.id` (`execution Execution @relation(fields: [executionId], references: [id], onDelete: Cascade)`).
- Enforced by unique indexes `@@unique([executionId, sequence])` and `@@unique([executionId, sourceRef])` in `apps/api/prisma/schema/delivery.prisma:857-858`.

### How `sourceRef` Makes Submission Idempotent

- Mechanism Name: `sameSubmission` (`apps/api/src/modules/delivery/delivery.report-service.ts:149`).
- Mechanism Behavior: When `body.sourceRef` is supplied, `createExecutionReport` queries `store.source(body.sourceRef)` (which executes `tx.executionReport.findFirst({ where: { executionId, sourceRef } })`). If an existing row is found, it invokes `sameSubmission(existing, body, kind)` comparing `kind`, `title`, `summary`, `bodyMarkdown`, `status`, `result`, `artifactType`, `artifactMetadata`, and `supersedesReportId`. If all match, it returns `{ data: { ...serializeExecutionReport(existing), findings: ... }, error: null }` without inserting a new row. If content differs, it rejects with error `projects/execution-report-source-conflict`.

---

## 5. `Execution` Identity Columns, Role, Lineage, and Attempt Numbering

- **File Path**: `apps/api/prisma/schema/delivery.prisma`, `apps/api/src/modules/delivery/brief-attempts.ts`
- **Exported Name**: `model Execution` in `apps/api/prisma/schema/delivery.prisma`; `sortBriefAttempts` in `apps/api/src/modules/delivery/brief-attempts.ts`.
- **Line of Evidence**:
  - `apps/api/prisma/schema/delivery.prisma:474`: `model Execution {`
  - `apps/api/src/modules/delivery/brief-attempts.ts:6`: `export function sortBriefAttempts<T extends { id: string; createdAt: bigint; continuationOfExecutionId?: string | null }>(rows: T[]): T[]`

### Model Identity Columns on `Execution`

- `modelKey` (`String? @map("model_key")`)
- `harnessKey` (`String? @map("harness_key")`)
- Effort field names:
  - Canonical/normalized: `reasoningEffort` (`String? @map("reasoning_effort")`)
  - Raw: `rawReasoningEffort` (`String? @map("raw_reasoning_effort")`)
  - Canonical mapping: `reasoningCanonical` (`String? @map("reasoning_canonical")`)
- Supporting identity columns: `rawModelIdentifier`, `canonicalModelKey`, `modelFamily`, `modelDeveloperOrgKey`, `modelProviderKey`, `harnessVersion`, `harnessOrgKey`, `controllerHarnessKey`, `routeKey`, `rawProfile`.
- Role: `role` (`String`)
- Lineage / Hierarchy: `parentExecutionId` (`String? @map("parent_execution_id")`)
- Brief: `briefId` (`String? @map("brief_id")`)

### Where Brief Attempts are Numbered

- Numbering function: `sortBriefAttempts` in `apps/api/src/modules/delivery/brief-attempts.ts:6`.
- Logic: Sorts attempts 1..N by `createdAt` ascending, then by depth in the `continuationOfExecutionId` chain for same-second attempts, then by `id`.
- Callers: `listBriefAttempts` and `listBriefAttemptSummaries` in `apps/api/src/modules/delivery/delivery.repository.ts:765, 772`, and `agent-session.mapper.ts:301`.

---

## 6. Authorization: `execution_report_submit` Write Checks

- **File Path**: `mcp/src/handlers.ts`, `mcp/src/authorization.ts`, `apps/api/src/modules/delivery/delivery.routes.ts`, `apps/api/src/modules/delivery/delivery.worker-authorization.ts`, `apps/api/src/modules/delivery/delivery.service.ts`, `apps/api/src/modules/delivery/delivery.report-service.ts`
- **Exported Name**: `handleExecutionReportSubmit` in `mcp/src/handlers.ts`; `requireExecutionWrite` in `mcp/src/authorization.ts`; `authorizeWorkerRequest` in `apps/api/src/modules/delivery/delivery.worker-authorization.ts`; `resolveEnabledTenant` in `apps/api/src/modules/delivery/delivery.service.ts`.
- **Line of Evidence**:
  - `mcp/src/handlers.ts:3810`: `export async function handleExecutionReportSubmit`
  - `mcp/src/authorization.ts:304`: `export function requireExecutionWrite`
  - `apps/api/src/modules/delivery/delivery.worker-authorization.ts:116`: `export async function authorizeWorkerRequest`
  - `apps/api/src/modules/delivery/delivery.service.ts:123`: `export async function resolveEnabledTenant`

### How `execution_report_submit` Checks Write Scope

1. MCP Handler (`mcp/src/handlers.ts:3815-3820`): `handleExecutionReportSubmit` checks `hasWriteScope(config)` and calls `requireExecutionWrite(config, execution)` from `mcp/src/authorization.ts:304`.
2. MCP Write Gate (`mcp/src/authorization.ts:304-337`): For role `orchestrator`, verifies `authorizeCapability` for `execution.manage`. For worker roles, checks caller identity matches `executionId` and verifies capability `execution.self.write`.
3. Client / Route: Calls `client.delivery.executions.reports.create(config.organizationId, execution, input)` which targets API route `POST /delivery/executions/:executionId/reports` in `apps/api/src/modules/delivery/delivery.routes.ts:98` protected by middlewares `[requireInternalKey, requireModules('delivery')]`.
4. API Worker Authorization (`apps/api/src/modules/delivery/delivery.worker-authorization.ts:116, 552-559`): `authorizeWorkerRequest` parses the delegation token claims; for `POST /delivery/executions/:executionId/reports`, it checks `allowed('delivery.self.create') && input.params.executionId === grant.executionId`.
5. API Service Execution (`apps/api/src/modules/delivery/delivery.report-service.ts:180-186`): Calls `resolveEnabledTenant(organizationId)` and `repository.withReportWrite(tenant.data.id, executionId, ...)` which locks the execution and run records for the authenticated tenant.

### Tenant and Access Resolution Functions

- Function resolving tenant: `resolveEnabledTenant` in `apps/api/src/modules/delivery/delivery.service.ts:123`.
- Functions resolving access:
  - In MCP: `authorizeCapability` in `mcp/src/authorization.ts:165` and `requireExecutionWrite` in `mcp/src/authorization.ts:304`.
  - In API (agent delegation): `authorizeWorkerRequest` in `apps/api/src/modules/delivery/delivery.worker-authorization.ts:116` with `resolveDelegatedScope`.
  - In API (user sessions): `providers.identity.resolveSessionAccess` in `apps/api/src/http/session-auth.ts:80`.
  - In Web app: `resolveAccessContext` in `src/lib/auth/access-context.ts:11` / `src/lib/auth/require-projects-context.ts:48` and `requireAppAccess`.

---

## 7. Usage After Phase 08: Storage and Run Rollup

- **File Path**: `apps/api/prisma/schema/delivery.prisma`, `apps/api/src/modules/delivery/delivery.usage.ts`, `apps/api/src/modules/delivery/delivery.repository.ts`
- **Exported Name**: `model ExecutionUsage`, `model UsageObservation` in `apps/api/prisma/schema/delivery.prisma`; `recomputeExecutionUsage`, `recordUsage`, `recordClientUsage` in `apps/api/src/modules/delivery/delivery.usage.ts`; `upsertExecutionUsage` in `apps/api/src/modules/delivery/delivery.repository.ts`.
- **Line of Evidence**:
  - `apps/api/prisma/schema/delivery.prisma:754`: `model ExecutionUsage {`
  - `apps/api/prisma/schema/delivery.prisma:782`: `model UsageObservation {`
  - `apps/api/src/modules/delivery/delivery.usage.ts:105`: `export async function recomputeExecutionUsage`

### Tables and Services Holding Per-Execution Usage

- Tables:
  - `ExecutionUsage` (`projects_execution_usage` in `delivery.prisma:754`): stores total token counts (`inputTokens`, `cachedInputTokens`, `outputTokens`, `reasoningTokens`, `cacheWrites`, `cacheReads`), request count, duration, reported cost/currency, calculated cost/currency, pricing ID, and model breakdown metadata.
  - `UsageObservation` (`projects_usage_observations` in `delivery.prisma:782`): records individual, deduplicated usage events tied to `tenantId`, `executionId`, `runId`, `projectId`, `harnessKey`, and `modelKey`.
- Service: `recomputeExecutionUsage` in `apps/api/src/modules/delivery/delivery.usage.ts:105` is the sole writer of `ExecutionUsage`, aggregating `UsageObservation` rows for the execution and calculating catalogue pricing.

### Function Rolling Up Usage for a Run

- `not found`: No Run-level usage rollup function exists in the codebase. `UsageObservation` records `runId`, but rollups are currently performed strictly per `executionId` by `recomputeExecutionUsage`.

---

## 8. Plan Import After Phase 07: Report Review Parser

- **File Path**: `sdk/src/planning-folder.ts`, `apps/api/src/modules/delivery/delivery.plan-import.ts`
- **Exported Name**: `parsePlanningFolder` in `sdk/src/planning-folder.ts`; `importPlanningFolder` in `apps/api/src/modules/delivery/delivery.plan-import.ts`.
- **Line of Evidence**:
  - `sdk/src/planning-folder.ts:167`: `export function parsePlanningFolder(files: readonly FolderFile[]): ParsedFolder`
  - `apps/api/src/modules/delivery/delivery.plan-import.ts:23`: `export async function importPlanningFolder`

### Parser Reading `## Orchestrator review`

- `not found`: In Phase 07 (`sdk/src/planning-folder.ts:323-402`), `parsePlanningFolder` parses front matter and stores the markdown body of each report as a single string (`body`), but does not parse `## Orchestrator review`, `### Findings`, or `### Corrections`. Phase 17e must introduce this parsing logic.

---

## 9. UI After Phase 12: Routes and Markdown Reference Extension Point

- **File Path**: `src/app/(app)/runs/executions/[executionId]/page.tsx`, `src/features/delivery/components/run-brief-timeline.tsx`, `src/components/ui/components/markdown.tsx`, `src/features/decisions/remark-decision-mentions.ts`, `src/features/decisions/decision-chip.tsx`
- **Exported Name**: `default` in `src/app/(app)/runs/executions/[executionId]/page.tsx`; `RunBriefTimeline` in `src/features/delivery/components/run-brief-timeline.tsx`; `Markdown` in `src/components/ui/components/markdown.tsx`; `remarkDecisionMentions` in `src/features/decisions/remark-decision-mentions.ts`; `DecisionChip` in `src/features/decisions/decision-chip.tsx`.
- **Line of Evidence**:
  - `src/app/(app)/runs/executions/[executionId]/page.tsx:25`: `export default async function Page(props: PageProps)`
  - `src/components/ui/components/markdown.tsx:28`: `export function Markdown({ content, className }: MarkdownProps)`
  - `src/components/ui/components/markdown.tsx:38`: `remarkPlugins={[remarkGfm, remarkDecisionMentions]}`
  - `src/components/ui/components/markdown.tsx:45`: `a: ({ href, children, ...props }) => {`

### Execution Detail Page Route

- File Route: `src/app/(app)/runs/executions/[executionId]/page.tsx`
- URL: `/runs/executions/:executionId`

### Brief Detail Page Route

- `not found` as a standalone page route. Brief details are rendered inside the Run detail page (`src/app/(app)/runs/[runId]/page.tsx`) when the `section=briefs` tab/query is active via `<RunBriefTimeline />` (`src/features/delivery/components/run-brief-timeline.tsx`).

### Shared Markdown Renderer Reference Extension Point

- File: `src/components/ui/components/markdown.tsx` (`Markdown` component).
- Extension architecture:
  1. `remarkPlugins`: Accepts AST plugins such as `remarkDecisionMentions` (from `src/features/decisions/remark-decision-mentions.ts`) which turn syntax like `[[decision:D08]]` into link nodes with custom URI schemes (`decision:<planKey>/<number>`).
  2. `urlTransform`: `safeUrl` validates allowed protocols (`http:`, `https:`, `mailto:`, `decision:`). Must be updated to allow `finding:`.
  3. `components.a`: Custom React component intercepting links matching custom URI schemes (e.g., `DECISION_HREF = /^decision:([^/]*)\/(\d+)$/`) and rendering specialized interactive components (e.g., `<DecisionChip />`).

---

## 10. ID Generation and Proposed Prefixes

- **File Path**: `apps/api/src/platform/ids.ts`
- **Exported Name**: `ENTITY_PREFIXES`, `EntityType`, `generateId`
- **Line of Evidence**:
  - `apps/api/src/platform/ids.ts:3`: `export const ENTITY_PREFIXES = {`
  - `apps/api/src/platform/ids.ts:195`: `export function generateId(entityType: EntityType): string`

### `ENTITY_PREFIXES` Entry Style

```ts
export const ENTITY_PREFIXES = {
  execution: 'agex_',
  executionReport: 'exrep_',
  runTask: 'itask_',
  runTaskAttempt: 'itaskatt_',
  verification: 'ver_',
  // Proposed:
  executionReview: 'exrev_',
  reviewFinding: 'rfind_',
  findingRemediation: 'frem_',
} as const
```

### Prefix Availability Confirmation

- `executionReview: 'exrev_'` -> Confirmed: NOT TAKEN.
- `reviewFinding: 'rfind_'` -> Confirmed: NOT TAKEN.
- `findingRemediation: 'frem_'` -> Confirmed: NOT TAKEN.

---

## 11. Error Registry Entry Style

- **File Path**: `apps/api/src/http/errors.ts`
- **Exported Name**: `ERROR_REGISTRY`, `getError`, `ProjectsError`
- **Line of Evidence**: `apps/api/src/http/errors.ts:500-503`:

```ts
  'projects/execution-report-not-found': {
    message: 'The execution report could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
```

### Declaration Pattern

Entries are declared in `export const ERROR_REGISTRY = { ... } satisfies Record<string, ErrorDefinition>`, where each error code maps to an object with `message: string` and `httpStatus: <number> as HttpStatusCode`.

---

## 12. Latest Migration Folder

- **File Path**: `apps/api/prisma/migrations/`
- **Exported Name / Folder**: `20261109170000_usage_ledger`
- **Line of Evidence**: Directory `apps/api/prisma/migrations/20261109170000_usage_ledger/`
- **Folder Name**: `20261109170000_usage_ledger`
  Phase 17b must pick a timestamp strictly later than `20261109170000` (e.g., `20261109180000_execution_reviews_and_findings`).

---

## 13. Assignment (D20): Brief Join, Task ID, and Attempt Creation

- **File Path**: `mcp/src/handlers.ts`, `apps/api/src/modules/delivery/delivery.execution-service.ts`, `apps/api/src/modules/delivery/brief-attempts.ts`, `apps/api/src/modules/run-tasks/run-task.attempt.repository.ts`
- **Exported Name**: `handleBriefContext` in `mcp/src/handlers.ts`; `joinBriefAttempt` and `createExecution` in `apps/api/src/modules/delivery/delivery.execution-service.ts`; `sortBriefAttempts` in `apps/api/src/modules/delivery/brief-attempts.ts`; `writeTaskAttempt` in `apps/api/src/modules/run-tasks/run-task.attempt.repository.ts`.
- **Line of Evidence**:
  - `mcp/src/handlers.ts:3067`: `const joined = await client.delivery.briefs.attempt(config.organizationId, parsed.data.brief, { ... })`
  - `apps/api/src/modules/delivery/delivery.execution-service.ts:1234`: `export async function joinBriefAttempt`
  - `apps/api/src/modules/run-tasks/run-task.attempt.repository.ts:50`: `export async function writeTaskAttempt`

### Where `brief_context` Joins an Execution to a Brief

- In `mcp/src/handlers.ts:3067` (`handleBriefContext`), calls `client.delivery.briefs.attempt(...)`.
- Routes to `POST /delivery/briefs/:briefId/attempts` (`apps/api/src/modules/delivery/delivery.routes.ts:294`).
- Handled by `joinBriefAttempt` in `apps/api/src/modules/delivery/delivery.execution-service.ts:1234`.
- Attempt ordering is computed via `sortBriefAttempts` in `apps/api/src/modules/delivery/brief-attempts.ts:6`.

### What Sets `Execution.taskId`

- Set in `createExecution` in `apps/api/src/modules/delivery/delivery.execution-service.ts:509` (`taskId: body.taskId ?? null`).
- `joinBriefAttempt` currently does NOT take or set `Execution.taskId`.

### How a `RunTaskAttempt` is Created for an Execution

- Via `writeTaskAttempt(tx, params)` in `apps/api/src/modules/run-tasks/run-task.attempt.repository.ts:50`. It acquires row-level locks, computes `attemptNumber: (current?.attemptNumber ?? 0) + 1`, generates ID via `generateId('runTaskAttempt')`, and persists the attempt row.

### Function 17c Will Extend to Bind an Execution to a `correction` Task

- API function: `joinBriefAttempt` in `apps/api/src/modules/delivery/delivery.execution-service.ts:1234` (and new service method `bindExecutionToCorrection` in `apps/api/src/modules/reviews/reviews.service.ts` invoked when `handleBriefContext` passes `correction`).

---

## 14. Provenance (Phase 09): `RepositoryChange` and Attribution Nullability

- **File Path**: `apps/api/prisma/schema/software.prisma`, `apps/api/src/modules/delivery/delivery.attribution.ts`
- **Exported Name**: `model RepositoryChange` in `apps/api/prisma/schema/software.prisma`; `getAttribution` in `apps/api/src/modules/delivery/delivery.attribution.ts`.
- **Line of Evidence**:
  - `apps/api/prisma/schema/software.prisma:149`: `model RepositoryChange {`
  - `apps/api/src/modules/delivery/delivery.attribution.ts:319`: `export async function getAttribution`

### Fields `RepositoryChange` Records Per Execution and Nullability

- `executionId` (`String? @map("execution_id")`): Nullable.
- `baseRevision` (`String? @map("base_revision")`): Nullable.
- `headRevision` (`String? @map("head_revision")`): Nullable.
- `runId` (`String? @map("run_id")`): Nullable.
- `invalidatedAt` (`BigInt? @map("invalidated_at")`): Nullable.
- `sourceRef` (`String @map("source_ref")`): Non-null.
- `observedAt` (`BigInt @map("observed_at")`): Non-null.
- Changed paths relation (`changedPaths RepositoryChangedPath[]`): Non-null relation; individual `RepositoryChangedPath.oldPath` is Nullable (`path` and `status` are non-null).

### In `getAttribution` Read (`delivery.attribution.ts:344-430`)

- `change` can be `null` if no `RepositoryChange` record with `source: 'execution-diff'` exists for `query.executionId`.
- When `change` is present, `change.baseRevision` can be `null`.
- `paths` can be an empty array `[]`.
- `brief` and `run` can be `null`.
- `execution.reasoningEffort`, `execution.rawModelIdentifier`, `execution.startedAt`, `execution.finishedAt` can be `null`.

---

## 15. Report to Work Chain: Structural Classification

- **File Path**: `apps/api/prisma/schema/delivery.prisma`
- **Exported Name**: `model ExecutionReport`, `model Execution`, `model RunTask` in `apps/api/prisma/schema/delivery.prisma`.
- **Line of Evidence**:
  - `apps/api/prisma/schema/delivery.prisma:853`: `execution Execution @relation(fields: [executionId], references: [id], onDelete: Cascade)`
  - `apps/api/prisma/schema/delivery.prisma:545`: `task RunTask? @relation("TaskWorkers", fields: [taskId], references: [id], onDelete: SetNull)`
  - `apps/api/prisma/schema/delivery.prisma:242`: `taskClass String? @map("task_class")`

### Chain Linkage

```
ExecutionReport (id, executionId)
   └─► Execution (id, role, taskId, briefId, modelKey, harnessKey, reasoningEffort)
          └─► RunTask (id, taskClass)
```

### Confirmation

Can be read without parsing `bodyMarkdown`: **CONFIRMED**.
The relationship chain is fully backed by relational foreign keys and indexes. Classification logic can execute purely against structured database columns:

1. If `execution.task?.taskClass === 'correction'` -> `work: 'corrective'`
2. Else if `execution.role === 'reviewer'` -> `work: 'review'`
3. Else -> `work: 'implementation'`

No parsing of headings, summaries, or `bodyMarkdown` is required or permitted.

---

## Name Used in Briefs 17b-17h → Real Name

| Brief    | Name Used in Brief                                                     | Real Name in Codebase                                                                                                                                | Location                                                                                            |
| -------- | ---------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| 17b      | "Routes mounted where `createPreferencesRouter` is mounted"            | `apps/api/src/http/routes.ts:140` (`router.use('/v1/organizations/:organizationId', createPreferencesRouter())`)                                     | `apps/api/src/http/routes.ts`                                                                       |
| 17b      | "Execution lookup: `retrieveExecution` in `delivery.repository.ts`"    | `retrieveExecution(tenantId, id)`                                                                                                                    | `apps/api/src/modules/delivery/delivery.repository.ts:742`                                          |
| 17b      | "Service result type: `ServiceResult<T>` and `resolveEnabledTenant`"   | `ServiceResult<T>`, `resolveEnabledTenant(organizationId)`                                                                                           | `apps/api/src/modules/delivery/delivery.service.ts:123`                                             |
| 17b      | "registration where other resources register"                          | `createProjectsClient` in `sdk/src/client.ts:78`                                                                                                     | `sdk/src/client.ts`                                                                                 |
| 17b      | "Migration timestamp later than every existing folder"                 | Existing latest is `20261109170000_usage_ledger`; use `20261109180000_execution_reviews_and_findings`                                                | `apps/api/prisma/migrations/`                                                                       |
| 17c      | "`TASK_CLASSES` in `sdk/src/work-structure.ts`"                        | `TASK_CLASSES = ['work', 'verification', 'integration', 'system'] as const` (needs `'correction'` added)                                             | `sdk/src/work-structure.ts:42`                                                                      |
| 17c      | "create a `RunTaskAttempt` through existing creator named in 17a §13"  | `writeTaskAttempt(tx, params)`                                                                                                                       | `apps/api/src/modules/run-tasks/run-task.attempt.repository.ts:50`                                  |
| 17c, 17d | "`handleBriefContext`'s join"                                          | `handleBriefContext` calls `client.delivery.briefs.attempt` -> `POST /delivery/briefs/:briefId/attempts` -> `joinBriefAttempt`                       | `mcp/src/handlers.ts:3067`, `apps/api/src/modules/delivery/delivery.execution-service.ts:1234`      |
| 17e      | "Parser: `parsePlanningFolder(files)` in `sdk/src/planning-folder.ts`" | `parsePlanningFolder` parses reports into `ParsedReport` but does not yet parse review/findings/corrections                                          | `sdk/src/planning-folder.ts:167`                                                                    |
| 17e      | "Importer: `delivery.plan-import.ts`"                                  | `importPlanningFolder`                                                                                                                               | `apps/api/src/modules/delivery/delivery.plan-import.ts:23`                                          |
| 17f      | "Usage per Execution: the rollup table or function named in 17a §7"    | Table `ExecutionUsage` (`projects_execution_usage`), function `recomputeExecutionUsage(tenantId, executionId)`. No Run-level rollup function exists. | `apps/api/prisma/schema/delivery.prisma:754`, `apps/api/src/modules/delivery/delivery.usage.ts:105` |
| 17f      | "effort field name"                                                    | `reasoningEffort` (and raw `rawReasoningEffort`)                                                                                                     | `apps/api/prisma/schema/delivery.prisma:507`                                                        |
| 17f      | "Brief attempt numbering (`brief-attempts.ts`)"                        | `sortBriefAttempts`                                                                                                                                  | `apps/api/src/modules/delivery/brief-attempts.ts:6`                                                 |
| 17g      | "Execution detail route"                                               | `src/app/(app)/runs/executions/[executionId]/page.tsx` (`/runs/executions/:executionId`)                                                             | `src/app/(app)/runs/executions/[executionId]/page.tsx`                                              |
| 17g      | "Brief detail route"                                                   | Standalone route not found; rendered inside Run detail (`/runs/[runId]?section=briefs`) via `<RunBriefTimeline />`                                   | `src/features/delivery/components/run-brief-timeline.tsx`                                           |
| 17g      | "Markdown reference-node extension point"                              | `Markdown` component using `remarkDecisionMentions` in `remarkPlugins` and `components.a` in `react-markdown`                                        | `src/components/ui/components/markdown.tsx:38, 45`                                                  |
| 17g      | "Decision chip component"                                              | `DecisionChip`                                                                                                                                       | `src/features/decisions/decision-chip.tsx`                                                          |
| 17h      | "Capability check: how 02b gates model guidance"                       | `modelGuidanceEnabled` checks `(await providers.runtimeFeatures.getCapabilities(organizationId)).modelGuidance`                                      | `apps/api/src/modules/guidance/guidance.service.ts:56`                                              |

---

## Briefs That Must Change Before They Start

1. **Brief 17b**:
   - Must specify migration folder timestamp as `20261109180000_execution_reviews_and_findings` (to be strictly later than `20261109170000_usage_ledger`).
   - Must note that SDK client resource registration is in `sdk/src/client.ts` in `createProjectsClient`.

2. **Brief 17c**:
   - Must update `TASK_CLASSES` in `sdk/src/work-structure.ts:42` to add `'correction'`.
   - Must clarify whether `'correction'` belongs in `SEMANTIC_TASK_CLASSES` (`sdk/src/work-structure.ts:54`) so it counts toward progress/projection or whether it is excluded.
   - Must name `writeTaskAttempt` in `apps/api/src/modules/run-tasks/run-task.attempt.repository.ts:50` as the function to create `RunTaskAttempt`.
   - Must clarify how `joinBriefAttempt` in `apps/api/src/modules/delivery/delivery.execution-service.ts` or `bindExecutionToCorrection` receives and sets `Execution.taskId`.

3. **Brief 17d**:
   - Must update `JoinBriefAttemptBody` schema in `sdk` and `delivery.schemas.ts` so `client.delivery.briefs.attempt` in `handleBriefContext` can transmit `correction` (or `correctionTaskId`).

4. **Brief 17f**:
   - Must note that no Run-level usage rollup function exists. Quality queries must query `ExecutionUsage` rows by `executionId`s belonging to the run/brief, or query `UsageObservation` directly.
   - Must reference `reasoningEffort` and `rawReasoningEffort` for effort fields.

5. **Brief 17g**:
   - Must update its scope to note that there is no standalone Brief detail page (`/briefs/[briefId]`). Brief UI lives inside the Run page (`src/app/(app)/runs/[runId]/page.tsx` when `section === 'briefs'`) in `<RunBriefTimeline />` (`src/features/delivery/components/run-brief-timeline.tsx`).
   - Must extend `safeUrl` in `src/components/ui/components/markdown.tsx` to permit the `finding:` protocol.
