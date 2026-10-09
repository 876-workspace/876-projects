import {
  activeDeliveryScopeSchema,
  activeDeliveryWorkSchema,
  type ActiveDeliveryScope,
  type ActiveDeliveryWork,
} from '@876/projects/contracts'

import type { ListPayload, ServiceResult } from '../../http/result.js'
import * as repository from './delivery.active-repository.js'
import { addExecutionPresence } from './delivery.presence.js'
import { resolveEnabledTenant } from './delivery.service.js'

type PhaseRollup = Awaited<
  ReturnType<typeof repository.listActivePhaseRollups>
>[number]

function serializePhaseScope(
  phase: PhaseRollup,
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
      Number(phase.latestActivityAt ?? 0),
      Number(phase.lastCompletedIssue?.completedAt ?? 0)
    ) || null
  const hasVerifyingRun = work.some((item) => item.run?.status === 'verifying')
  const deliveryState =
    phase.status === 'paused'
      ? 'paused'
      : liveAgentIds.size > 0
        ? 'active'
        : hasVerifyingRun
          ? 'verifying'
          : phase.issueBlocked > 0 && !phase.nextIssue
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
      kind: 'phase',
      id: phase.id,
      key: phase.key,
      title: phase.name,
      status: phase.status,
    },
    project: {
      id: phase.projectId,
      key: phase.projectKey,
      name: phase.projectName,
    },
    deliveryState,
    presence: {
      state: presence,
      liveAgentCount: liveAgentIds.size,
      liveRunCount: liveRunIds.size,
      lastActivityAt: latestActivityAt,
    },
    progress: {
      issueTotal: phase.issueTotal,
      issueCompleted: phase.issueCompleted,
      issueActive: phase.issueActive,
      issueBlocked: phase.issueBlocked,
      percent:
        phase.issueTotal === 0
          ? 0
          : Math.round((phase.issueCompleted / phase.issueTotal) * 100),
    },
    currentWork: preview,
    currentWorkHasMore: work.length > preview.length,
    lastCompletedIssue: phase.lastCompletedIssue
      ? {
          ...phase.lastCompletedIssue,
          completedAt: Number(phase.lastCompletedIssue.completedAt),
        }
      : null,
    nextIssue: phase.nextIssue,
    cycle: phase.cycle,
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
  input: { projectId?: string; limit?: number } = {}
): Promise<ServiceResult<ListPayload<ActiveDeliveryScope>>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error !== null) return tenant

  const limit = input.limit ?? 25
  const phaseRows = await repository.listActivePhaseRollups(
    tenant.data.id,
    input.projectId,
    limit
  )
  const phases = phaseRows.slice(0, limit)
  const [phaseRowsOfWork, issueRowsOfWork] = await Promise.all([
    phases.length
      ? repository.listActiveWork(tenant.data.id, {
          projectId: input.projectId,
          milestoneIds: phases.map((phase) => phase.id),
          perMilestoneLimit: 6,
          limit: phases.length * 6,
          liveOnly: false,
        })
      : Promise.resolve([]),
    repository.listActiveWork(tenant.data.id, {
      projectId: input.projectId,
      excludeMilestoneIds: phases.map((phase) => phase.id),
      limit: 100,
      liveOnly: false,
    }),
  ])

  const now = Math.floor(Date.now() / 1000)
  const phaseWork = phaseRowsOfWork.map((row) =>
    addExecutionPresence(activeDeliveryWorkSchema.parse(row.item), now)
  )
  const issueWork = issueRowsOfWork
    .slice(0, 100)
    .map((row) =>
      addExecutionPresence(activeDeliveryWorkSchema.parse(row.item), now)
    )
  const phaseScopes = phases.map((phase) =>
    serializePhaseScope(
      phase,
      phaseWork.filter((item) => item.phase?.id === phase.id),
      now
    )
  )
  const issueScopes = issueWork.map((item) => serializeIssueScope(item, now))
  const remaining = Math.max(0, limit - phaseScopes.length)

  return {
    data: {
      items: [...phaseScopes, ...issueScopes].slice(0, limit),
      hasMore:
        phaseRows.length > limit ||
        issueScopes.length > remaining ||
        issueRowsOfWork.length > 100,
      totalCount: null,
    },
    error: null,
  }
}
