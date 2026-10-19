import { z } from 'zod'
import { projectIdentitySchema } from './project-identity'

import {
  activeDeliveryWorkSchema,
  activeExecutionSummarySchema,
  liveTaskPreviewSchema,
} from './delivery-provenance-types'

const count = z.number().int().nonnegative()
const timestamp = z.number().int().nonnegative()

export const liveDeliveryStateSchema = z.enum([
  'live',
  'verifying',
  'handoff',
  'waiting',
  'blocked',
  'paused',
  'completed-recently',
  'failed-recently',
  'needs-attention',
  'ready-to-finalize',
  'interrupted-recently',
])
export type LiveDeliveryState = z.infer<typeof liveDeliveryStateSchema>
export const liveDeliveryLifecycleSchema = z.object({
  label: z.string().optional(),
  readiness: z.enum(['not-ready', 'ready', 'blocked', 'terminal']).optional(),
  runtime: z.enum(['live', 'no-signal', 'stopped', 'none']).optional(),
  section: z.enum(['live', 'waiting', 'attention', 'recent']).optional(),
  state: liveDeliveryStateSchema,
  reason: z.string().nullable(),
  startedAt: timestamp.nullable(),
  lastActivityAt: timestamp.nullable(),
  completedAt: timestamp.nullable(),
  failedAt: timestamp.nullable(),
  contested: z.boolean(),
})

export const activeDeliveryScopeKindSchema = z.enum([
  'milestone',
  'cycle',
  'issue',
])

export const activeDeliveryScopeIdentitySchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('milestone'),
    id: z.string().min(1),
    key: z.string().min(1),
    title: z.string(),
    status: z.string().min(1),
  }),
  z.strictObject({
    kind: z.literal('cycle'),
    id: z.string().min(1),
    number: z.number().int(),
    title: z.string(),
    startsAt: timestamp,
    endsAt: timestamp,
  }),
  z.strictObject({
    kind: z.literal('issue'),
    id: z.string().min(1),
    identifier: z.string().min(1),
    title: z.string(),
  }),
])

export const activeDeliveryScopeSchema = z.strictObject({
  object: z.literal('active-delivery-scope'),
  scope: activeDeliveryScopeIdentitySchema,
  project: z.strictObject({
    id: z.string().min(1),
    key: z.string().min(1),
    name: z.string(),
    identity: projectIdentitySchema.optional(),
  }),
  deliveryState: z.enum([
    'active',
    'waiting',
    'blocked',
    'verifying',
    'paused',
  ]),
  lifecycle: liveDeliveryLifecycleSchema.optional(),
  summary: z.string().max(280).nullable().optional(),
  clocks: z
    .strictObject({
      liveSince: timestamp.nullable(),
      currentWorkStartedAt: timestamp.nullable(),
      lastMeaningfulActivityAt: timestamp.nullable(),
    })
    .optional(),
  signal: z
    .strictObject({
      state: z.enum(['live', 'stale', 'lost']),
      lastSeenAt: timestamp.nullable(),
    })
    .optional(),
  milestoneBreadcrumb: z
    .object({ id: z.string(), title: z.string() })
    .nullable()
    .optional(),
  presence: z.strictObject({
    state: z.enum(['live', 'recent', 'offline']),
    liveAgentCount: count,
    liveRunCount: count,
    lastActivityAt: timestamp.nullable(),
    basis: z.enum(['lease', 'activity', 'none']).optional(),
    recentAgentCount: count.optional(),
    queuedAgentCount: count.optional(),
    staleAgentCount: count.optional(),
    quietSince: timestamp.nullable().optional(),
  }),
  progress: z.strictObject({
    current: z.array(liveTaskPreviewSchema).max(2).optional(),
    upcoming: z.array(liveTaskPreviewSchema).max(2).optional(),
    recent: z.array(liveTaskPreviewSchema).max(1).optional(),
    issueTotal: count,
    issueCompleted: count,
    issueActive: count,
    issueBlocked: count,
    percent: z.number().int().min(0).max(100),
    briefs: z
      .object({
        total: count,
        completed: count,
        running: count,
        queued: count,
        blocked: count,
        currentIndex: count.nullable(),
      })
      .nullable()
      .optional(),
    steps: z
      .object({ total: count, currentIndex: count.nullable() })
      .nullable()
      .optional(),
    tasks: z
      .object({
        total: count,
        completed: count,
        inProgress: count,
        blocked: count,
        failed: count,
      })
      .nullable()
      .optional(),
    verification: z
      .object({ passed: count, failed: count, pending: count, skipped: count })
      .nullable()
      .optional(),
  }),
  currentWork: z.array(activeDeliveryWorkSchema),
  executions: z.array(activeExecutionSummarySchema).optional(),
  briefs: activeDeliveryWorkSchema.shape.briefs.optional(),
  recentEvents: activeDeliveryWorkSchema.shape.recentEvents,
  currentWorkHasMore: z.boolean(),
  lastCompletedIssue: z
    .strictObject({
      id: z.string().min(1),
      identifier: z.string().min(1),
      title: z.string(),
      completedAt: timestamp,
    })
    .nullable(),
  nextIssue: z
    .strictObject({
      id: z.string().min(1),
      identifier: z.string().min(1),
      title: z.string(),
      status: z.string().min(1),
      priority: z.string().min(1),
    })
    .nullable(),
  cycle: z
    .strictObject({
      id: z.string().min(1),
      number: z.number().int(),
      name: z.string(),
    })
    .nullable(),
  latestActivityAt: timestamp.nullable(),
})

export const activeDeliveryScopeListSchema = z.strictObject({
  generatedAt: timestamp.optional(),
  object: z.literal('list'),
  data: z.array(activeDeliveryScopeSchema),
  has_more: z.boolean(),
  url: z.string(),
  total_count: z.number().int().nonnegative().nullable(),
})

export const listActiveDeliveryScopesQuerySchema = z.strictObject({
  liveDelivery: z
    .union([
      z.boolean(),
      z.enum(['true', 'false']).transform((value) => value === 'true'),
    ])
    .optional(),
  projectId: z.string().trim().min(1).optional(),
  limit: z.number().int().min(1).max(100).optional(),
  includeAttention: z
    .union([
      z.boolean(),
      z.enum(['true', 'false']).transform((value) => value === 'true'),
    ])
    .optional(),
})

export type ActiveDeliveryScopeKind = z.infer<
  typeof activeDeliveryScopeKindSchema
>
export type ActiveDeliveryScopeIdentity = z.infer<
  typeof activeDeliveryScopeIdentitySchema
>
export type ActiveDeliveryScope = z.infer<typeof activeDeliveryScopeSchema>
export type LiveDeliveryScope = ActiveDeliveryScope
export type ListActiveDeliveryScopesQuery = z.infer<
  typeof listActiveDeliveryScopesQuerySchema
>

export interface ResolveActiveDeliveryScopeInput {
  issue: { id: string; identifier: string; title: string }
  milestone: {
    id: string
    key: string
    title: string
    status: string
    incompleteIssueCount: number
    issueCount: number
    hasStartedIssue: boolean
    hasNonterminalRun: boolean
    hasRecentCompletionActivity: boolean
  } | null
  cycle: {
    id: string
    number: number
    title: string
    startsAt: number
    endsAt: number
  } | null
  cycleDeliveryFocus: boolean
}

function isActiveMilestone(
  milestone: ResolveActiveDeliveryScopeInput['milestone']
): milestone is NonNullable<ResolveActiveDeliveryScopeInput['milestone']> {
  if (
    !milestone ||
    milestone.status === 'completed' ||
    milestone.status === 'canceled'
  )
    return false
  if (milestone.issueCount < 2) return false

  if (milestone.status === 'active' || milestone.status === 'paused')
    return true

  return (
    milestone.status === 'open' &&
    milestone.incompleteIssueCount > 0 &&
    (milestone.hasStartedIssue ||
      milestone.hasNonterminalRun ||
      milestone.hasRecentCompletionActivity)
  )
}

export function resolveActiveDeliveryScope(
  input: ResolveActiveDeliveryScopeInput
): ActiveDeliveryScopeIdentity {
  if (isActiveMilestone(input.milestone))
    return {
      kind: 'milestone',
      id: input.milestone.id,
      key: input.milestone.key,
      title: input.milestone.title,
      status: input.milestone.status,
    }

  if (input.cycle && input.cycleDeliveryFocus)
    return {
      kind: 'cycle',
      id: input.cycle.id,
      number: input.cycle.number,
      title: input.cycle.title,
      startsAt: input.cycle.startsAt,
      endsAt: input.cycle.endsAt,
    }

  return {
    kind: 'issue',
    id: input.issue.id,
    identifier: input.issue.identifier,
    title: input.issue.title,
  }
}

export function activeDeliveryScopeKey(
  scope: Pick<ActiveDeliveryScopeIdentity, 'kind' | 'id'>
): `${ActiveDeliveryScopeKind}:${string}` {
  return `${scope.kind}:${scope.id}`
}
