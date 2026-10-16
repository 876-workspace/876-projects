import {
  activeDeliveryScopeSchema,
  activeDeliveryWorkSchema,
  type ActiveDeliveryScope,
  type ActiveDeliveryWork,
} from '@876/projects/contracts'
import {
  manualProjectIdentitySchema,
  projectIdentitySchema,
  resolveProjectIdentity,
} from '@876/projects/project-identity'

import type { ListPayload, ServiceResult } from '../../http/result.js'
import * as repository from './delivery.active-repository.js'
import { addExecutionPresence } from './delivery.presence.js'
import { attachRuntimeDimensions } from './delivery.runtime-dimensions.js'
import { resolveEnabledTenant } from './delivery.service.js'
import { decorateScope } from './delivery.live-projection.js'
import { getLogger } from '../../platform/logger.js'
import {
  listModels,
  listHarnesses,
  resolveExecutionDisplayAttribution,
} from '../ai-catalog/index.js'
import { listProjections } from '../runtime/index.js'

type MilestoneRollup = Awaited<
  ReturnType<typeof repository.listActiveMilestoneRollups>
>[number]

function serializeMilestoneScope(
  milestone: MilestoneRollup,
  work: ActiveDeliveryWork[],
  now: number
): ActiveDeliveryScope {
  const liveExecutions = work.flatMap((item) =>
    item.activeExecutions.filter(
      (execution) =>
        execution.status === 'running' && execution.presence?.state === 'live'
    )
  )
  const liveRunIds = new Set(
    work
      .filter((item) => item.presence?.state === 'live')
      .flatMap((item) => (item.run ? [item.run.id] : []))
  )
  const liveAgentIds = new Set(liveExecutions.map((execution) => execution.id))
  const latestWorkAt = work.reduce<number | null>(
    (latest, item) => Math.max(latest ?? 0, item.latestActivity.at),
    null
  )
  const latestActivityAt =
    Math.max(
      latestWorkAt ?? 0,
      Number(milestone.latestActivityAt ?? 0),
      Number(milestone.lastCompletedIssue?.completedAt ?? 0)
    ) || null
  const hasVerifyingRun = work.some((item) => item.run?.status === 'verifying')
  const deliveryState =
    milestone.status === 'paused'
      ? 'paused'
      : liveAgentIds.size > 0
        ? 'active'
        : hasVerifyingRun
          ? 'verifying'
          : milestone.issueBlocked > 0 && !milestone.nextIssue
            ? 'blocked'
            : 'waiting'
  const presence =
    liveAgentIds.size > 0
      ? 'live'
      : latestActivityAt && now - latestActivityAt < 120
        ? 'recent'
        : 'offline'
  const preview = work.slice(0, 4)

  return activeDeliveryScopeSchema.parse({
    object: 'active-delivery-scope',
    scope: {
      kind: 'milestone',
      id: milestone.id,
      key: milestone.key,
      title: milestone.name,
      status: milestone.status,
    },
    summary: milestone.summary,
    project: {
      id: milestone.projectId,
      key: milestone.projectKey,
      name: milestone.projectName,
      identity: resolveProjectIdentity(
        milestone.manualIdentity == null
          ? null
          : manualProjectIdentitySchema.parse(milestone.manualIdentity),
        milestone.detectedIdentity == null
          ? null
          : projectIdentitySchema.parse(milestone.detectedIdentity)
      ),
    },
    deliveryState,
    presence: {
      state: presence,
      liveAgentCount: liveAgentIds.size,
      liveRunCount: liveRunIds.size,
      lastActivityAt: latestActivityAt,
    },
    progress: {
      issueTotal: milestone.issueTotal,
      issueCompleted: milestone.issueCompleted,
      issueActive: milestone.issueActive,
      issueBlocked: milestone.issueBlocked,
      percent:
        milestone.issueTotal === 0
          ? 0
          : Math.round((milestone.issueCompleted / milestone.issueTotal) * 100),
    },
    currentWork: preview,
    currentWorkHasMore: work.length > preview.length,
    lastCompletedIssue: milestone.lastCompletedIssue
      ? {
          ...milestone.lastCompletedIssue,
          completedAt: Number(milestone.lastCompletedIssue.completedAt),
        }
      : null,
    nextIssue: milestone.nextIssue,
    cycle: milestone.cycle,
    latestActivityAt,
  })
}

function serializeIssueScope(item: ActiveDeliveryWork, now: number) {
  return activeDeliveryScopeSchema.parse({
    object: 'active-delivery-scope',
    scope: {
      kind: 'issue',
      id: item.issue.id,
      identifier: item.issue.identifier,
      title: item.issue.title,
    },
    summary: item.issue.summary ?? null,
    project: item.project,
    deliveryState: item.run?.status === 'verifying' ? 'verifying' : 'active',
    presence: {
      state:
        item.presence?.state === 'live'
          ? 'live'
          : item.latestActivity.at && now - item.latestActivity.at < 120
            ? 'recent'
            : 'offline',
      liveAgentCount: item.activeExecutions.filter(
        (execution) =>
          execution.status === 'running' && execution.presence?.state === 'live'
      ).length,
      liveRunCount: item.presence?.state === 'live' && item.run ? 1 : 0,
      lastActivityAt: item.latestActivity.at,
    },
    progress: {
      issueTotal: 1,
      issueCompleted: 0,
      issueActive: 1,
      issueBlocked: item.blocked ? 1 : 0,
      percent: 0,
    },
    currentWork: [item],
    currentWorkHasMore: false,
    lastCompletedIssue: null,
    nextIssue: null,
    cycle: item.cycle
      ? {
          id: item.cycle.id,
          number: item.cycle.number,
          name: item.cycle.name,
        }
      : null,
    latestActivityAt: item.latestActivity.at,
  })
}

export async function listActiveDeliveryScopes(
  organizationId: string,
  input: { projectId?: string; limit?: number; includeAttention?: boolean } = {}
): Promise<ServiceResult<ListPayload<ActiveDeliveryScope>>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error !== null) return tenant

  const limit = input.limit ?? 25
  const milestoneReadLimit = 100
  const milestoneRows = await repository.listActiveMilestoneRollups(
    tenant.data.id,
    input.projectId,
    milestoneReadLimit,
    input.includeAttention
  )
  const milestones = milestoneRows.slice(0, milestoneReadLimit)
  const [milestoneRowsOfWork, issueRowsOfWork] = await Promise.all([
    milestones.length
      ? repository.listActiveWork(tenant.data.id, {
          projectId: input.projectId,
          milestoneIds: milestones.map((milestone) => milestone.id),
          perMilestoneLimit: 6,
          limit: milestones.length * 6,
          liveOnly: false,
          liveView: true,
          includeAttention: input.includeAttention,
        })
      : Promise.resolve([]),
    repository.listActiveWork(tenant.data.id, {
      projectId: input.projectId,
      excludeMilestoneIds: milestones.map((milestone) => milestone.id),
      limit: 100,
      liveOnly: false,
      liveView: true,
      includeAttention: input.includeAttention,
    }),
  ])

  const now = Math.floor(Date.now() / 1000)
  const hasWork = milestoneRowsOfWork.length + issueRowsOfWork.length > 0
  const [modelsResult, harnessesResult] = hasWork
    ? await Promise.all([
        listModels(organizationId),
        listHarnesses(organizationId),
      ])
    : [
        { data: [], error: null },
        { data: [], error: null },
      ]
  if (modelsResult.error) return modelsResult
  if (harnessesResult.error) return harnessesResult
  function attribute(item: ActiveDeliveryWork) {
    for (const execution of [
      ...item.activeExecutions,
      ...(item.orchestrator ? [item.orchestrator] : []),
    ]) {
      const display = resolveExecutionDisplayAttribution(
        execution,
        modelsResult.data!,
        harnessesResult.data!
      )
      execution.modelName = display.modelName
      execution.harnessName = display.harnessName
      execution.modelIconKey = display.modelIconKey
      execution.harnessIconKey = display.harnessIconKey
      execution.attributionResolution = display.attributionResolution
    }
    return item
  }
  const pausedByMilestoneId = new Map(
    milestones.map((milestone) => [milestone.id, milestone.status === 'paused'])
  )
  const parsedMilestoneWork = milestoneRowsOfWork.map((row) =>
    activeDeliveryWorkSchema.parse(row.item)
  )
  const parsedIssueWork = issueRowsOfWork
    .slice(0, 100)
    .map((row) => activeDeliveryWorkSchema.parse(row.item))
  // One batch read feeds runtime-plane evidence into display state;
  // executions without a projection row keep the legacy bridge.
  const projectionExecutionIds = [
    ...new Set(
      [...parsedMilestoneWork, ...parsedIssueWork].flatMap((item) => [
        ...item.activeExecutions.map((execution) => execution.id),
        ...(item.orchestrator ? [item.orchestrator.id] : []),
      ])
    ),
  ]
  const projectionsResult = hasWork
    ? await listProjections(organizationId, projectionExecutionIds)
    : { data: [], error: null }
  if (projectionsResult.error) return projectionsResult
  const runtimeProjections = new Map(
    projectionsResult.data.map((projection) => [
      projection.executionId,
      projection,
    ])
  )
  const milestoneWork = parsedMilestoneWork.map((item) =>
    attribute(
      addExecutionPresence(item, now, {
        paused:
          (item.milestone?.id != null &&
            pausedByMilestoneId.get(item.milestone.id)) ??
          false,
        runtimeProjections,
      })
    )
  )
  const issueWork = parsedIssueWork.map((row) =>
    attribute(
      addExecutionPresence(row, now, { paused: false, runtimeProjections })
    )
  )
  // Read-time §12.3 dimensions (admission, todo source, enforcement).
  // Failures attach nothing; existing presence/display still render.
  const [milestoneWithRuntime, issueWithRuntime] = await Promise.all([
    attachRuntimeDimensions(tenant.data.id, milestoneWork, now),
    attachRuntimeDimensions(tenant.data.id, issueWork, now),
  ])
  const milestoneScopes = milestones.map((milestone) => {
    const work = milestoneWithRuntime.filter(
      (item) => item.milestone?.id === milestone.id
    )
    return decorateScope(
      serializeMilestoneScope(milestone, work, now),
      work,
      now,
      milestone.completedAt == null ? null : Number(milestone.completedAt)
    )
  })
  const issueScopes = issueWithRuntime.map((item) => {
    const scope = serializeIssueScope(item, now)
    scope.milestoneBreadcrumb = item.milestone
      ? { id: item.milestone.id, title: item.milestone.name }
      : null
    return decorateScope(scope, [item], now)
  })
  const order = [
    'live',
    'verifying',
    'handoff',
    'waiting',
    'blocked',
    'paused',
    'failed-recently',
    'completed-recently',
    'needs-attention',
  ]
  const scopes = [...milestoneScopes, ...issueScopes]
    .filter(
      ({ classification, scope }) =>
        classification.homeVisible ||
        (input.includeAttention &&
          classification.attentionVisible &&
          scope.currentWork.some(
            (item) =>
              item.untrackedActivityAt != null ||
              (item.run &&
                !['completed', 'failed', 'canceled'].includes(item.run.status))
          ))
    )
    .map(({ scope }) => scope)
    .sort(
      (a, b) =>
        order.indexOf(a.lifecycle!.state) - order.indexOf(b.lifecycle!.state) ||
        (b.presence.lastActivityAt ?? 0) - (a.presence.lastActivityAt ?? 0) ||
        b.presence.liveAgentCount - a.presence.liveAgentCount ||
        a.scope.title.localeCompare(b.scope.title)
    )

  const projected = scopes.slice(0, limit)
  const log = getLogger('live-delivery')
  if (log.isLevelEnabled('debug'))
    log.debug(
      {
        serverTime: now,
        scopes: projected.map((scope) => ({
          scopeId: scope.scope.id,
          lifecycleState: scope.lifecycle?.state,
          reason: scope.lifecycle?.reason,
          liveAgentCount: scope.presence.liveAgentCount,
          runIds: scope.currentWork.flatMap((work) =>
            work.run ? [work.run.id] : []
          ),
          executions: scope.executions?.map((execution) => ({
            id: execution.id,
            leaseObservedAt: execution.leaseObservedAt,
            expiresAt: execution.presence?.expiresAt,
          })),
        })),
      },
      'live_snapshot_projected'
    )

  return {
    data: {
      generatedAt: now,
      items: projected,
      hasMore:
        milestoneRows.length > milestoneReadLimit ||
        scopes.length > limit ||
        issueRowsOfWork.length > 100,
      totalCount: null,
    },
    error: null,
  }
}
