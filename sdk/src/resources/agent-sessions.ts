import { z } from 'zod'
import { STORED_END_REASONS } from '../agent-end-reason.js'
import { request } from '../request.js'
import { runMilestoneSchema } from '../run-milestones.js'
import type { Runtime } from '../runtime.js'
import { observerHealthSchema } from '../runtime/display-state.js'
import { END_CLASSES } from '../runtime/tap.js'
import type {
  RequestOptions,
  AgentSession,
  StartAgentSessionInput,
  UpdateAgentSessionInput,
  EndAgentSessionInput,
  ListAgentSessionsQuery,
} from '../types.js'
import {
  AGENT_SESSION_STAGES,
  AGENT_SESSION_OUTCOMES,
  RUNTIME_STATUSES,
  RUNTIME_AUTHORITIES,
} from '../types/agent-sessions.js'

const field = z.object({
  value: z.string().nullable(),
  source: z.enum(['observed', 'reported']).nullable(),
})
const runtimeSummarySchema = z.object({
  source: z.enum(['stream', 'transcript', 'hook', 'process', 't3', 'none']),
  observerHealth: observerHealthSchema.nullable(),
  openTurnStartedAt: z.string().nullable(),
  currentTool: z
    .object({
      name: z.string(),
      category: z.string().nullable(),
      startedAt: z.string(),
    })
    .nullable(),
  filesTouched: z.object({
    count: z.number(),
    recent: z.array(z.string()),
  }),
  tokens: z
    .object({
      in: z.number(),
      out: z.number(),
      cached: z.number(),
    })
    .nullable(),
  lastActivityAt: z.string().nullable(),
  waiting: z
    .object({
      reason: z.enum(['host-busy', 'quota', 'approval', 'input', 'delegating']),
      since: z.string(),
      detail: z.string().nullable(),
    })
    .nullable(),
  endClass: z.enum(END_CLASSES).nullable(),
})
const sessionSchema: z.ZodType<AgentSession> = z.lazy(() =>
  z.object({
    accessRequests: z
      .array(
        z.object({
          id: z.string(),
          executionId: z.string(),
          issueId: z.string(),
          capability: z.string(),
          reason: z.string(),
          status: z.string(),
        })
      )
      .optional(),
    id: z.string(),
    rootId: z.string(),
    parentId: z.string().nullable(),
    depth: z.number(),
    projectId: z.string(),
    issueId: z.string(),
    issueKey: z.string().nullable(),
    runId: z.string(),
    goalId: z.string().nullable(),
    title: z.string(),
    stage: z.enum(AGENT_SESSION_STAGES),
    stageHistory: z
      .array(z.object({ stage: z.enum(AGENT_SESSION_STAGES), at: z.string() }))
      .optional(),
    milestones: z.array(runMilestoneSchema).optional(),
    attempts: z
      .array(
        z.object({
          issueId: z.string(),
          executionId: z.string(),
          number: z.number().int().positive(),
          outcome: z.enum(['partial', 'completed', 'failed']).nullable(),
          briefId: z.string().nullable(),
          predecessorBriefId: z.string().nullable(),
          continuationReason: z.string().nullable(),
        })
      )
      .optional(),
    state: z.enum(['active', 'idle', 'stalled', 'ended']),
    progressStatus: z
      .enum(['reported', 'no_progress', 'telemetry_lost', 'unknown'])
      .optional(),
    outcome: z.enum(AGENT_SESSION_OUTCOMES).nullable(),
    endReason: z
      .object({
        reason: z.enum(STORED_END_REASONS),
        detail: z.string().nullable(),
      })
      .nullable()
      .optional(),
    summary: z.string().nullable(),
    note: z.string().nullable(),
    identity: z.object({
      harness: field,
      harnessVersion: field,
      model: field,
      reasoningEffort: field,
      role: z.string().nullable(),
    }),
    assignment: z
      .object({
        task: z.object({ id: z.string(), title: z.string() }).nullable(),
        brief: z
          .object({
            id: z.string(),
            key: z.string().optional(),
            title: z.string(),
          })
          .nullable(),
      })
      .optional(),
    runtime: z
      .object({
        provider: z.string(),
        authority: z.string(),
        accessMode: z.string().nullable(),
        threadRef: z.string().nullable().optional(),
        runRef: z.string().nullable().optional(),
        machineId: z.string().nullable().optional(),
        pid: z.number().int().nullable().optional(),
        metadata: z.record(z.string(), z.unknown()).nullable().optional(),
      })
      .nullable()
      .optional(),
    runtimeSummary: runtimeSummarySchema.optional(),
    processStatus: z.enum(RUNTIME_STATUSES).nullable().optional(),
    processHeartbeatAt: z.string().nullable().optional(),
    processAuthority: z.enum(RUNTIME_AUTHORITIES).nullable().optional(),
    briefId: z.string().nullable().optional(),
    briefKey: z.string().nullable().optional(),
    attempt: z.number().int().positive().nullable().optional(),
    nativeRef: z.string().nullable().optional(),
    launchFailed: z.boolean().optional(),
    taskCounts: z.object({ total: z.number(), done: z.number() }),
    currentTask: z.string().nullable(),
    report: z
      .object({
        id: z.string(),
        status: z.string(),
        result: z.string().nullable(),
        title: z.string(),
        summary: z.string().nullable().optional(),
        submittedAt: z.string(),
      })
      .nullable()
      .optional(),
    tasks: z
      .array(
        z.object({
          id: z.string(),
          title: z.string(),
          status: z.enum(['pending', 'in_progress', 'done', 'skipped']),
          position: z.number(),
          issueId: z.string().optional(),
          workerExecutions: z
            .array(
              z.object({
                id: z.string(),
                issueId: z.string(),
                status: z.string(),
                stage: z.string().nullable(),
                stepId: z.string().nullable(),
                briefId: z.string().nullable(),
              })
            )
            .optional(),
          workerStatus: z.string().nullable().optional(),
        })
      )
      .optional(),
    startedAt: z.string(),
    lastActivityAt: z.string().nullable(),
    endedAt: z.string().nullable(),
    changedPaths: z.array(z.string()).optional(),
    releaseNotices: z
      .array(
        z.object({
          releaseUnitId: z.string(),
          unit: z.string(),
          fileCount: z.number().int().nonnegative(),
          required: z.boolean(),
          message: z.string(),
        })
      )
      .optional(),
    warnings: z
      .array(
        z.object({
          code: z.string(),
          message: z.string(),
          required: z.boolean(),
          unit: z.string().optional(),
          fileCount: z.number().int().nonnegative().optional(),
        })
      )
      .optional(),
    children: z.array(sessionSchema).optional(),
  })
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
        z.object({
          session: sessionSchema,
          url: z.string(),
          workerBrief: z.string().max(600),
        })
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
        z.object({ sessions: z.array(sessionSchema) })
      )
    },
    retrieve(organizationId: string, id: string, options: RequestOptions = {}) {
      return request(
        runtime,
        { method: 'GET', path: path(organizationId, id), ...options },
        sessionSchema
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
