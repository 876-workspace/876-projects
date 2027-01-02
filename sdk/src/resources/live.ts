import { z } from 'zod'

import type { AgentActivityKind } from '../agent-activity.js'
import { request } from '../request.js'
import type { Runtime } from '../runtime.js'
import type { RequestOptions } from '../types.js'
import type {
  AgentSessionOutcome,
  AgentSessionStage,
  AgentSessionTaskStatus,
} from '../types/agent-sessions.js'
import type {
  ListLiveAgentsQuery,
  ListLiveChangesQuery,
  ListLiveOrchestratorsQuery,
  ListLiveTodosQuery,
  LiveAgent,
  LiveBrief,
  LiveCursorList,
  LiveDeleted,
  LiveGoal,
  LiveHealth,
  LiveIssue,
  LiveList,
  LiveOrchestrator,
  LiveProject,
  LiveReport,
  LiveState,
  LiveTodo,
  LiveUser,
  RetrieveLiveRecordQuery,
} from '../types/live-records.js'

// Parsing is forward-compatible, as for agent sessions: an older tool reads a
// newer API that adds fields, enum values or kinds of changed record.
const openEnum = <T extends string>(): z.ZodType<T> =>
  z.string().min(1) as unknown as z.ZodType<T>

const projectSchema: z.ZodType<LiveProject> = z.looseObject({
  object: z.literal('project'),
  id: z.string(),
  key: z.string(),
  name: z.string(),
})
const goalSchema: z.ZodType<LiveGoal> = z.looseObject({
  object: z.literal('goal'),
  id: z.string(),
  key: z.string(),
  name: z.string(),
})
const issueSchema: z.ZodType<LiveIssue> = z.looseObject({
  object: z.literal('issue'),
  id: z.string(),
  key: z.string(),
  title: z.string(),
  status: z.string(),
})
const briefSchema: z.ZodType<LiveBrief> = z.looseObject({
  object: z.literal('brief'),
  id: z.string(),
  key: z.string(),
  title: z.string(),
})
const userSchema: z.ZodType<LiveUser> = z.looseObject({
  object: z.literal('user'),
  id: z.string(),
  name: z.string().nullable(),
})
const reportSchema: z.ZodType<LiveReport> = z.looseObject({
  object: z.literal('execution_report'),
  id: z.string(),
  status: z.string(),
  result: z.string().nullable(),
  title: z.string(),
  summary: z.string(),
  submitted_at: z.number(),
})

const listShape = <T>(item: z.ZodType<T>) => ({
  object: z.literal('list'),
  url: z.string(),
  has_more: z.boolean(),
  data: z.array(item),
})
const listSchema = <T>(item: z.ZodType<T>): z.ZodType<LiveList<T>> =>
  z.looseObject(listShape(item))
const cursorListSchema = <T>(
  item: z.ZodType<T>
): z.ZodType<LiveCursorList<T>> =>
  z.looseObject({ ...listShape(item), cursor: z.string().nullable() })

const todoSchema: z.ZodType<LiveTodo> = z.looseObject({
  object: z.literal('live.todo'),
  id: z.string().min(1),
  agent: z.string(),
  title: z.string(),
  status: openEnum<AgentSessionTaskStatus>(),
  done: z.boolean(),
  position: z.number(),
  started_at: z.number().nullable(),
  completed_at: z.number().nullable(),
  updated_at: z.number(),
})

const countsShape = {
  agent_counts: z.looseObject({
    queued: z.number(),
    running: z.number(),
    finished: z.number(),
    failed: z.number(),
    total: z.number(),
  }),
  todo_counts: z.looseObject({ done: z.number(), total: z.number() }),
}

const sessionShape = {
  id: z.string().min(1),
  title: z.string(),
  state: openEnum<LiveState>(),
  health: openEnum<LiveHealth>().nullable(),
  outcome: openEnum<AgentSessionOutcome>().nullable(),
  stage: openEnum<AgentSessionStage>(),
  project: z.union([z.string(), projectSchema]),
  run: z.string(),
  user: z.union([z.string(), userSchema]).nullable(),
  harness: z.string().nullable(),
  model: z.string().nullable(),
  effort: z.string().nullable(),
  // Optional with no default: absent means hidden, null means unknown.
  machine: z.string().nullable().optional(),
  account: z.string().nullable().optional(),
  ...countsShape,
  todo_state: z.enum(['synced', 'none', 'unsupported']),
  current_todo: z.looseObject({ id: z.string(), title: z.string() }).nullable(),
  activity: z
    .looseObject({
      text: z.string(),
      kind: openEnum<AgentActivityKind>(),
      at: z.number(),
    })
    .nullable(),
  started_at: z.number().nullable(),
  last_active_at: z.number().nullable(),
  ended_at: z.number().nullable(),
  todos: listSchema(todoSchema).optional(),
}

const agentSchema: z.ZodType<LiveAgent> = z.looseObject({
  ...sessionShape,
  object: z.literal('live.agent'),
  parent: z.string(),
  orchestrator: z.string(),
  issue: z.union([z.string(), issueSchema]).nullable(),
  issue_key: z.string().nullable(),
  brief: z.union([z.string(), briefSchema]).nullable(),
  role: z.string().nullable(),
  queue: z
    .looseObject({
      reason: z.string().nullable(),
      detail: z.string().nullable().optional(),
      since: z.number(),
    })
    .nullable(),
  report: z.union([z.string(), reportSchema]).nullable(),
})

const orchestratorSchema: z.ZodType<LiveOrchestrator> = z.looseObject({
  ...sessionShape,
  object: z.literal('live.orchestrator'),
  goal: z.union([z.string(), goalSchema]).nullable(),
  issues: z.array(z.union([z.string(), issueSchema])),
  issue_keys: z.array(z.string()),
  agent_preview: z
    .array(
      z.looseObject({
        state: openEnum<LiveState>(),
        harness: z.string().nullable(),
        model: z.string().nullable(),
      })
    )
    .optional(),
  agents: listSchema(agentSchema).optional(),
})

const deletedSchema: z.ZodType<LiveDeleted> = z.looseObject({
  object: openEnum<LiveDeleted['object']>(),
  id: z.string().min(1),
  deleted: z.literal(true),
})

type LiveChange = LiveOrchestrator | LiveAgent | LiveDeleted

/** `deleted: true` decides first, then `object`. An unknown kind is kept as is. */
const changeSchema = z
  .looseObject({ object: z.string() })
  .transform((value, context): LiveChange => {
    const schema: z.ZodType<LiveChange> | null =
      value.deleted === true
        ? deletedSchema
        : value.object === 'live.orchestrator'
          ? orchestratorSchema
          : value.object === 'live.agent'
            ? agentSchema
            : null
    if (!schema) return value as unknown as LiveChange
    const parsed = schema.safeParse(value)
    if (parsed.success) return parsed.data
    for (const issue of parsed.error.issues)
      context.addIssue({
        code: 'custom',
        message: issue.message,
        path: issue.path,
      })
    return z.NEVER
  })

export function createLiveResource(runtime: Runtime) {
  const root = (organizationId: string) =>
    `/v1/organizations/${encodeURIComponent(organizationId)}/delivery/live`
  const orchestrator = (organizationId: string, id: string) =>
    `${root(organizationId)}/orchestrators/${encodeURIComponent(id)}`
  const agent = (organizationId: string, id: string) =>
    `${root(organizationId)}/agents/${encodeURIComponent(id)}`
  return {
    orchestrators: {
      /** Level 1: the running and queued orchestrators, with counts. */
      list(
        organizationId: string,
        query: ListLiveOrchestratorsQuery = {},
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'GET',
            path: `${root(organizationId)}/orchestrators`,
            query: { ...query },
            ...options,
          },
          cursorListSchema(orchestratorSchema)
        )
      },
      retrieve(
        organizationId: string,
        id: string,
        query: RetrieveLiveRecordQuery = {},
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'GET',
            path: orchestrator(organizationId, id),
            query: { ...query },
            ...options,
          },
          orchestratorSchema
        )
      },
      /** Level 2: the agents of one orchestrator. */
      agents(
        organizationId: string,
        id: string,
        query: ListLiveAgentsQuery = {},
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'GET',
            path: `${orchestrator(organizationId, id)}/agents`,
            query: { ...query },
            ...options,
          },
          cursorListSchema(agentSchema)
        )
      },
    },
    agents: {
      /** Level 3: one agent. */
      retrieve(
        organizationId: string,
        id: string,
        query: RetrieveLiveRecordQuery = {},
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'GET',
            path: agent(organizationId, id),
            query: { ...query },
            ...options,
          },
          agentSchema
        )
      },
      /** The todos of an agent; `id` may also be an orchestrator. */
      todos(
        organizationId: string,
        id: string,
        query: ListLiveTodosQuery = {},
        options: RequestOptions = {}
      ) {
        return request(
          runtime,
          {
            method: 'GET',
            path: `${agent(organizationId, id)}/todos`,
            query: { ...query },
            ...options,
          },
          listSchema(todoSchema)
        )
      },
    },
    /** The records that changed since a cursor. */
    changes(
      organizationId: string,
      query: ListLiveChangesQuery,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(organizationId)}/changes`,
          query: { ...query },
          ...options,
        },
        cursorListSchema(changeSchema)
      )
    },
  }
}
