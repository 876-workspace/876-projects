import { z } from 'zod'

import {
  activeDeliveryWorkSchema,
  activeExecutionSummarySchema,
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
])
export type LiveDeliveryState = z.infer<typeof liveDeliveryStateSchema>
export const liveDeliveryLifecycleSchema = z.object({
  state: liveDeliveryStateSchema,
  reason: z.string().nullable(),
  startedAt: timestamp.nullable(),
  lastActivityAt: timestamp.nullable(),
  completedAt: timestamp.nullable(),
  failedAt: timestamp.nullable(),
  contested: z.boolean(),
})

export const activeDeliveryScopeKindSchema = z.enum(['phase', 'cycle', 'issue'])

export const activeDeliveryScopeIdentitySchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('phase'),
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
  }),
  deliveryState: z.enum([
    'active',
    'waiting',
    'blocked',
    'verifying',
    'paused',
  ]),
  lifecycle: liveDeliveryLifecycleSchema.optional(),
  phaseBreadcrumb: z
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
  phase: {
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

function isActivePhase(
  phase: ResolveActiveDeliveryScopeInput['phase']
): phase is NonNullable<ResolveActiveDeliveryScopeInput['phase']> {
  if (!phase || phase.status === 'completed' || phase.status === 'canceled')
    return false
  if (phase.issueCount < 2) return false

  if (phase.status === 'active' || phase.status === 'paused') return true

  return (
    phase.status === 'open' &&
    phase.incompleteIssueCount > 0 &&
    (phase.hasStartedIssue ||
      phase.hasNonterminalRun ||
      phase.hasRecentCompletionActivity)
  )
}

export function resolveActiveDeliveryScope(
  input: ResolveActiveDeliveryScopeInput
): ActiveDeliveryScopeIdentity {
  if (isActivePhase(input.phase))
    return {
      kind: 'phase',
      id: input.phase.id,
      key: input.phase.key,
      title: input.phase.title,
      status: input.phase.status,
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
