import { z } from 'zod'
import type { StoredEndReason } from '../agent-end-reason.js'
import type { LiveAgent, LiveScope } from '../live-view.js'
import { request } from '../request.js'
import {
  claimOrCreateResultSchema,
  issueClaimLineSchema,
  pathCheckResultSchema,
  pathIndexSchema,
  type ClaimOrCreateInput,
  type PathCheckInput,
} from '../types/issue-claims.js'
import type { RunMilestone } from '../run-milestones.js'
import type { Runtime } from '../runtime.js'
import type { ObserverHealth } from '../runtime/display-state.js'
import type { EndClass } from '../runtime/tap.js'
import type {
  RequestOptions,
  AgentSession,
  StartAgentSessionInput,
  UpdateAgentSessionInput,
  EndAgentSessionInput,
  ListAgentSessionsQuery,
} from '../types.js'
import type {
  AgentIdentityField,
  AgentIdentitySource,
  AgentSessionIdentity,
  AgentSessionOutcome,
  AgentSessionReport,
  AgentSessionRuntime,
  AgentSessionStage,
  AgentSessionState,
  AgentSessionStatus,
  AgentSessionTask,
  AgentSessionTaskStatus,
  RuntimeAuthority,
  RuntimeStatus,
} from '../types/agent-sessions.js'

/**
 * Agent session response parsing is forward-compatible (PROJ-164): an MCP or
 * CLI build older than the deployed Projects API must still be able to start,
 * read, update and end sessions when the API adds fields, evolves optional
 * projection sub-objects (such as `attempts` or `runtimeSummary`), grows
 * `workerBrief`, or introduces new enum values. Core session identity (`id`)
 * stays required so corrupt responses still fail with `projects/invalid-response`.
 */
const openEnum = <T extends string>(): z.ZodType<T> =>
  z.string().min(1) as unknown as z.ZodType<T>

function tolerantOptional<T>(schema: z.ZodType<T>): z.ZodType<T | undefined> {
  return z
    .unknown()
    .optional()
    .transform((value): T | undefined => {
      if (value === undefined) return undefined
      const parsed = schema.safeParse(value)
      return parsed.success ? parsed.data : undefined
    }) as z.ZodType<T | undefined>
}

const emptyIdentityField = (): AgentIdentityField => ({
  value: null,
  source: null,
})

const field: z.ZodType<AgentIdentityField> = z
  .object({
    value: z.string().nullable().default(null),
    source: openEnum<AgentIdentitySource>().nullable().default(null),
  })
  .loose()

const identitySchema: z.ZodType<AgentSessionIdentity> = z
  .object({
    harness: field.default(emptyIdentityField),
    harnessVersion: field.default(emptyIdentityField),
    model: field.default(emptyIdentityField),
    catalogModel: z
      .object({ key: z.string(), name: z.string() })
      .loose()
      .nullable()
      .optional(),
    reasoningEffort: field.default(emptyIdentityField),
    role: z.string().nullable().default(null),
    typeName: z.string().nullable().default(null),
  })
  .loose()

const runtimeSummarySchema: z.ZodType<AgentSessionRuntime> = z
  .object({
    source: openEnum<
      'stream' | 'transcript' | 'hook' | 'process' | 't3' | 'rex' | 'none'
    >(),
    observerHealth: openEnum<ObserverHealth>().nullable().default(null),
    openTurnStartedAt: z.string().nullable().default(null),
    currentTool: z
      .object({
        name: z.string(),
        category: z.string().nullable().default(null),
        startedAt: z.string(),
      })
      .loose()
      .nullable()
      .default(null),
    filesTouched: z
      .object({
        count: z.number(),
        recent: z.array(z.string()),
      })
      .loose()
      .default(() => ({ count: 0, recent: [] })),
    tokens: z
      .object({
        in: z.number(),
        out: z.number(),
        cached: z.number(),
      })
      .loose()
      .nullable()
      .default(null),
    lastActivityAt: z.string().nullable().default(null),
    waiting: z
      .object({
        reason: openEnum<
          'host-busy' | 'quota' | 'approval' | 'input' | 'delegating'
        >(),
        since: z.string(),
        detail: z.string().nullable().default(null),
      })
      .loose()
      .nullable()
      .default(null),
    endClass: openEnum<EndClass>().nullable().default(null),
  })
  .loose()

const tolerantMilestoneSchema: z.ZodType<RunMilestone> = z
  .object({
    kind: openEnum<RunMilestone['kind']>(),
    at: z.number().int().nonnegative(),
    source: z
      .object({
        type: openEnum<RunMilestone['source']['type']>(),
        id: z.string(),
        url: z.string(),
      })
      .loose(),
  })
  .loose()

const tolerantAttemptSchema: z.ZodType<
  NonNullable<AgentSession['attempts']>[number]
> = z
  .object({
    issueId: z.string(),
    executionId: z.string(),
    number: z.number().int().positive(),
    outcome: openEnum<'partial' | 'completed' | 'failed'>()
      .nullable()
      .default(null),
    briefId: z.string().nullable().default(null),
    briefRevision: z.number().int().nullable().default(null),
  })
  .loose()

const accessRequestSchema: z.ZodType<
  NonNullable<AgentSession['accessRequests']>[number]
> = z
  .object({
    id: z.string(),
    executionId: z.string(),
    issueId: z.string(),
    capability: z.string(),
    reason: z.string(),
    status: z.string(),
  })
  .loose()

const stageHistoryEntrySchema: z.ZodType<
  NonNullable<AgentSession['stageHistory']>[number]
> = z
  .object({
    stage: openEnum<AgentSessionStage>(),
    at: z.string(),
  })
  .loose()

const endReasonSchema: z.ZodType<NonNullable<AgentSession['endReason']>> = z
  .object({
    reason: openEnum<StoredEndReason>(),
    detail: z.string().nullable().default(null),
  })
  .loose()

const assignmentSchema: z.ZodType<NonNullable<AgentSession['assignment']>> = z
  .object({
    task: z
      .object({ id: z.string(), title: z.string() })
      .loose()
      .nullable()
      .default(null),
    brief: z
      .object({
        id: z.string(),
        key: z.string().optional(),
        title: z.string(),
      })
      .loose()
      .nullable()
      .default(null),
  })
  .loose()

const runtimeBindingSchema: z.ZodType<NonNullable<AgentSession['runtime']>> = z
  .object({
    provider: z.string(),
    authority: z.string(),
    accessMode: z.string().nullable().default(null),
    threadRef: z.string().nullable().optional(),
    runRef: z.string().nullable().optional(),
    machineId: z.string().nullable().optional(),
    pid: z.number().int().nullable().optional(),
    pidStartTime: z.string().nullable().optional(),
    attemptNumber: z.number().int().positive().optional(),
    previousRuntimeBindingId: z.string().nullable().optional(),
    restartReason: z.string().nullable().optional(),
    metadata: z.record(z.string(), z.unknown()).nullable().optional(),
  })
  .loose()

const reportSchema: z.ZodType<AgentSessionReport> = z
  .object({
    id: z.string(),
    status: z.string(),
    result: z.string().nullable().default(null),
    title: z.string(),
    summary: z.string().nullable().optional(),
    submittedAt: z.string(),
    synthetic: z.boolean().optional(),
  })
  .loose()

const taskSchema: z.ZodType<AgentSessionTask> = z
  .object({
    id: z.string(),
    title: z.string(),
    status: openEnum<AgentSessionTaskStatus>(),
    position: z.number(),
    issueId: z.string().optional(),
    workerExecutions: z
      .array(
        z
          .object({
            id: z.string(),
            issueId: z.string(),
            status: z.string(),
            stage: z.string().nullable().default(null),
            stepId: z.string().nullable().default(null),
            briefId: z.string().nullable().default(null),
          })
          .loose()
      )
      .optional(),
    workerStatus: z.string().nullable().optional(),
  })
  .loose()

const releaseNoticeSchema: z.ZodType<
  NonNullable<AgentSession['releaseNotices']>[number]
> = z
  .object({
    releaseUnitId: z.string(),
    unit: z.string(),
    fileCount: z.number().int().nonnegative(),
    required: z.boolean(),
    message: z.string(),
  })
  .loose()

const warningSchema: z.ZodType<NonNullable<AgentSession['warnings']>[number]> =
  z
    .object({
      code: z.string(),
      message: z.string(),
      required: z.boolean(),
      unit: z.string().optional(),
      fileCount: z.number().int().nonnegative().optional(),
    })
    .loose()

const sessionSchema: z.ZodType<AgentSession> = z.lazy(() =>
  z
    .object({
      accessRequests: tolerantOptional(z.array(accessRequestSchema)),
      id: z.string().min(1),
      rootId: z.string().default(''),
      parentId: z.string().nullable().default(null),
      depth: z.number().default(0),
      projectId: z.string().default(''),
      issueId: z.string().default(''),
      issueKey: z.string().nullable().default(null),
      unplanned: tolerantOptional(z.boolean()),
      runId: z.string().default(''),
      goalId: z.string().nullable().default(null),
      goalName: z.string().nullable().optional(),
      title: z.string().default(''),
      stage: openEnum<AgentSessionStage>(),
      executionStatus: z.string(),
      stageHistory: tolerantOptional(z.array(stageHistoryEntrySchema)),
      milestones: tolerantOptional(z.array(tolerantMilestoneSchema)),
      attempts: tolerantOptional(z.array(tolerantAttemptSchema)),
      state: openEnum<AgentSessionState>(),
      progressStatus:
        tolerantOptional(
          openEnum<'reported' | 'no_progress' | 'telemetry_lost' | 'unknown'>()
        ),
      outcome: openEnum<AgentSessionOutcome>().nullable().default(null),
      endReason: tolerantOptional(endReasonSchema.nullable()),
      summary: z.string().nullable().default(null),
      note: z.string().nullable().default(null),
      identity: identitySchema.default(() => ({
        harness: emptyIdentityField(),
        harnessVersion: emptyIdentityField(),
        model: emptyIdentityField(),
        reasoningEffort: emptyIdentityField(),
        role: null,
        typeName: null,
      })),
      assignment: tolerantOptional(assignmentSchema),
      runtime: tolerantOptional(runtimeBindingSchema.nullable()),
      runtimeSummary: tolerantOptional(runtimeSummarySchema),
      processStatus: tolerantOptional(openEnum<RuntimeStatus>().nullable()),
      processHeartbeatAt: z.string().nullable().optional(),
      processAuthority: tolerantOptional(
        openEnum<RuntimeAuthority>().nullable()
      ),
      briefId: z.string().nullable().optional(),
      briefKey: z.string().nullable().optional(),
      attempt: z.number().int().positive().nullable().optional(),
      nativeRef: z.string().nullable().optional(),
      launchFailed: z.boolean().optional(),
      taskCounts: z
        .object({ total: z.number(), done: z.number() })
        .loose()
        .default(() => ({ total: 0, done: 0 })),
      currentTask: z.string().nullable().default(null),
      report: tolerantOptional(reportSchema.nullable()),
      tasks: tolerantOptional(z.array(taskSchema)),
      startedAt: z.string().default(''),
      lastActivityAt: z.string().nullable().default(null),
      endedAt: z.string().nullable().default(null),
      changedPaths: tolerantOptional(z.array(z.string())),
      releaseNotices: tolerantOptional(z.array(releaseNoticeSchema)),
      warnings: tolerantOptional(z.array(warningSchema)),
      children: z.array(sessionSchema).optional(),
    })
    .loose()
)

const statusSchema: z.ZodType<AgentSessionStatus> = z
  .object({
    object: z.literal('agent_session_status'),
    id: z.string().min(1),
    runId: z.string(),
    parentId: z.string().nullable(),
    projectId: z.string(),
    briefId: z.string().nullable(),
    nativeRef: z.string().nullable(),
    identity: identitySchema,
    state: openEnum<AgentSessionState>(),
    executionStatus: z.string(),
    processStatus: openEnum<RuntimeStatus>().nullable(),
    processAuthority: openEnum<RuntimeAuthority>().nullable(),
    runtime: runtimeBindingSchema.nullable(),
    outcome: openEnum<AgentSessionOutcome>().nullable(),
    endReason: endReasonSchema.nullable(),
    stage: openEnum<AgentSessionStage>(),
    currentTask: z.string().nullable(),
    quotaWait: z
      .object({ since: z.string(), detail: z.string().nullable() })
      .nullable(),
    lastActivityAt: z.string().nullable(),
    endedAt: z.string().nullable(),
    revision: z.string().min(1),
  })
  .loose()

const liveAgentSchema: z.ZodType<LiveAgent> = z.lazy(() =>
  z
    .object({
      executionId: z.string().min(1),
      role: openEnum<LiveAgent['role']>(),
      issueKey: z.string().nullable(),
      title: z.string(),
      harness: z.string().nullable(),
      model: z.string().nullable(),
      effort: z.string().nullable(),
      state: openEnum<AgentSessionState>(),
      startedAt: z.string(),
      lastHeartbeatAt: z.string().nullable(),
      userId: z.string().nullable(),
      userName: z.string().nullable(),
      parentId: z.string().optional(),
      brief: z
        .object({ id: z.string(), title: z.string() })
        .nullable()
        .optional(),
      machineId: z.string().nullable().optional(),
      account: z.string().nullable().optional(),
      runtime: z
        .object({
          provider: z.string(),
          pid: z.number().nullable(),
          ref: z.string().nullable(),
        })
        .nullable()
        .optional(),
      workers: z.array(liveAgentSchema),
    })
    .loose()
)

export function createAgentSessionsResource(runtime: Runtime) {
  const root = (organizationId: string) =>
    `/v1/organizations/${encodeURIComponent(organizationId)}/delivery/agent-sessions`
  const path = (organizationId: string, id: string) =>
    `${root(organizationId)}/${encodeURIComponent(id)}`
  return {
    start(
      organizationId: string,
      input: StartAgentSessionInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        { method: 'POST', path: root(organizationId), body: input, ...options },
        z
          .object({
            session: sessionSchema,
            url: z
              .string()
              .nullish()
              .transform((value) => value ?? ''),
            workerBrief: z
              .string()
              .nullish()
              .transform((value) => value ?? ''),
          })
          .loose()
      )
    },
    list(
      organizationId: string,
      query: ListAgentSessionsQuery = {},
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: root(organizationId),
          query: { ...query },
          ...options,
        },
        z.object({ sessions: z.array(sessionSchema) }).loose()
      )
    },
    /**
     * The live view: running orchestrators with their running workers. `team`
     * lists every running agent in the Projects the caller can read; machine,
     * account and runtime appear only where the caller may see them.
     */
    live(
      organizationId: string,
      query: { scope?: LiveScope; machine?: string } = {},
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(organizationId)}/live`,
          query: { ...query },
          ...options,
        },
        z
          .object({ object: z.literal('list'), data: z.array(liveAgentSchema) })
          .loose()
      )
    },
    /** Live Issue claims, one compact line each, for the context digest. */
    claims(
      organizationId: string,
      query: { projectId?: string; limit?: number } = {},
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `/v1/organizations/${encodeURIComponent(organizationId)}/delivery/issue-claims`,
          query: { ...query },
          ...options,
        },
        z.object({ claims: z.array(issueClaimLineSchema) }).loose()
      )
    },
    /**
     * Claims the open Issue with this defect fingerprint, or creates and claims
     * one, in one transaction. Another holder fails with ISSUE_CLAIMED, whose
     * details name the Issue and the holder.
     */
    claimOrCreate(
      organizationId: string,
      input: ClaimOrCreateInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `/v1/organizations/${encodeURIComponent(organizationId)}/delivery/issue-claims/claim-or-create`,
          body: input,
          ...options,
        },
        claimOrCreateResultSchema
      )
    },
    /** The server's verdict for one edit: allow, extend (the path joins the session's claim) or block. */
    pathCheck(
      organizationId: string,
      sessionId: string,
      input: PathCheckInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `/v1/organizations/${encodeURIComponent(organizationId)}/delivery/agent-sessions/${encodeURIComponent(sessionId)}/path-check`,
          body: input,
          ...options,
        },
        pathCheckResultSchema
      )
    },
    /** Every claim and uncommitted checkout the caller may see, redacted for them: the daemon's local path index. */
    pathIndex(organizationId: string, options: RequestOptions = {}) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `/v1/organizations/${encodeURIComponent(organizationId)}/delivery/issue-claims/index`,
          ...options,
        },
        pathIndexSchema
      )
    },
    retrieve(organizationId: string, id: string, options: RequestOptions = {}) {
      return request(
        runtime,
        { method: 'GET', path: path(organizationId, id), ...options },
        sessionSchema
      )
    },
    /**
     * The session's state alone, for callers that poll it. With `known`, the
     * last answer, an unchanged session costs an empty `304` and `known` comes
     * back as the answer.
     */
    retrieveStatus(
      organizationId: string,
      id: string,
      {
        known,
        ...options
      }: RequestOptions & { known?: AgentSessionStatus | undefined } = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: path(organizationId, id),
          query: { view: 'status' },
          ...options,
          ...(known
            ? { headers: { 'if-none-match': `"${known.revision}"` } }
            : {}),
        },
        statusSchema,
        known
      )
    },
    update(
      organizationId: string,
      id: string,
      input: UpdateAgentSessionInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${path(organizationId, id)}/update`,
          body: input,
          ...options,
        },
        sessionSchema
      )
    },
    end(
      organizationId: string,
      id: string,
      input: EndAgentSessionInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${path(organizationId, id)}/end`,
          body: input,
          ...options,
        },
        sessionSchema
      )
    },
  }
}
