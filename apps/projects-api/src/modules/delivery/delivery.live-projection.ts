import {
  activeDeliveryScopeSchema,
  type ActiveDeliveryScope,
  type ActiveDeliveryWork,
} from '@876/projects/contracts'
import {
  classifyLiveDelivery,
  QUIET_HINT_AFTER_SECONDS,
  HANDOFF_GRACE_SECONDS,
} from './delivery.live-state.js'
import { getLogger } from '../../platform/logger.js'
const log = getLogger('live-delivery')

export function decorateScope(
  scope: ActiveDeliveryScope,
  work: ActiveDeliveryWork[],
  now: number,
  milestoneCompletedAt: number | null = null
) {
  const executions = [
    ...new Map(
      work
        .flatMap((item) => [
          ...(item.orchestrator ? [item.orchestrator] : []),
          ...item.activeExecutions,
        ])
        .map((execution) => [execution.id, execution])
    ).values(),
  ]
  const lastActivityAt =
    Math.max(
      milestoneCompletedAt ?? 0,
      scope.lastCompletedIssue?.completedAt ?? 0,
      ...work.map((item) => item.meaningfulActivityAt ?? 0),
      ...work.map((item) => item.untrackedActivityAt ?? 0),
      ...executions.map((execution) => execution.lastActivityAt ?? 0),
      ...work.map((item) => item.harnessSession?.admittedAt ?? 0)
    ) || null
  const nonterminal =
    (!work.length &&
      scope.scope.kind === 'milestone' &&
      !['completed', 'canceled'].includes(scope.scope.status)) ||
    work.some(
      (item) =>
        (item.run &&
          !['completed', 'failed', 'canceled'].includes(item.run.status)) ||
        (!item.run &&
          item.harnessSession?.status === 'active' &&
          item.harnessSession.admittedAt != null)
    )
  const completedAt =
    scope.scope.kind === 'milestone' && scope.scope.status === 'completed'
      ? milestoneCompletedAt
      : !nonterminal
        ? Math.max(
            0,
            ...work
              .filter((item) => item.run?.status === 'completed')
              .map((item) => item.run?.completedAt ?? item.latestActivity.at)
          ) || null
        : null
  const failedAt = !nonterminal
    ? Math.max(
        0,
        ...work
          .filter((item) => item.run?.status === 'failed')
          .map((item) => item.run?.completedAt ?? item.latestActivity.at)
      ) || null
    : null
  const live = executions.filter(
    (execution) =>
      execution.status === 'running' &&
      execution.presence?.state === 'live' &&
      execution.presence.expiresAt != null &&
      execution.presence.expiresAt >= now
  )
  const primary = work[0]
  const lastSeenAt =
    Math.max(
      0,
      ...executions.map((execution) => execution.leaseObservedAt ?? 0)
    ) || null
  const rootStarts = executions
    .filter((execution) => execution.parentExecutionId === null)
    .flatMap((execution) =>
      execution.startedAt == null ? [] : [execution.startedAt]
    )
  const currentStarts = (primary?.taskPreview?.current ?? []).flatMap((task) =>
    task.startedAt == null ? [] : [task.startedAt]
  )
  scope.clocks = {
    liveSince: rootStarts.length ? Math.min(...rootStarts) : null,
    currentWorkStartedAt: currentStarts.length
      ? Math.min(...currentStarts)
      : (primary?.currentStep?.startedAt ??
        primary?.run?.startedAt ??
        (rootStarts.length ? Math.min(...rootStarts) : null)),
    lastMeaningfulActivityAt: lastActivityAt,
  }
  scope.signal = {
    state: live.length
      ? 'live'
      : lastSeenAt != null && now - lastSeenAt <= 150
        ? 'stale'
        : 'lost',
    lastSeenAt,
  }
  scope.progress.current = primary?.taskPreview?.current ?? []
  scope.progress.upcoming = primary?.taskPreview?.upcoming ?? []
  scope.progress.recent = primary?.taskPreview?.recent ?? []
  const briefs = primary?.briefs ?? []
  const currentBriefIndex = briefs.findIndex((brief) =>
    executions.some(
      (execution) =>
        execution.briefId === brief.id && execution.status === 'running'
    )
  )
  scope.progress.briefs = briefs.length
    ? {
        total: briefs.length,
        completed: briefs.filter((brief) =>
          ['completed', 'closed'].includes(brief.status)
        ).length,
        running: briefs.filter((brief) =>
          executions.some(
            (execution) =>
              execution.briefId === brief.id && execution.status === 'running'
          )
        ).length,
        queued: briefs.filter(
          (brief) =>
            ['draft', 'ready', 'dispatched'].includes(brief.status) &&
            !executions.some(
              (execution) =>
                execution.briefId === brief.id && execution.status === 'running'
            )
        ).length,
        blocked: briefs.filter((brief) => brief.status === 'blocked').length,
        currentIndex: currentBriefIndex >= 0 ? currentBriefIndex + 1 : null,
      }
    : null
  scope.progress.steps = primary?.stepProgress ?? null
  scope.progress.tasks = primary?.taskCounts.total ? primary.taskCounts : null
  scope.progress.verification = work.length
    ? work.reduce(
        (total, item) => ({
          passed: total.passed + item.verification.passed,
          failed: total.failed + item.verification.failed,
          pending: total.pending + item.verification.pending,
          skipped: total.skipped + item.verification.skipped,
        }),
        { passed: 0, failed: 0, pending: 0, skipped: 0 }
      )
    : null
  const classification = classifyLiveDelivery({
    now,
    liveAgents: live.length,
    nonterminal,
    // Server writes keep Recent work discoverable without resetting the
    // meaningful-work clock used above. They cannot raise liveAgents.
    lastActivityAt:
      Math.max(
        lastActivityAt ?? 0,
        ...executions.map((e) => e.lastServerActivityAt ?? 0)
      ) || null,
    verifying: work.some((item) => item.run?.status === 'verifying'),
    verificationAt:
      Math.max(0, ...work.map((item) => item.verification.activityAt ?? 0)) ||
      null,
    blocked: work.some((item) => item.blocked),
    paused: scope.scope.kind === 'milestone' && scope.scope.status === 'paused',
    nextReady: work.some((item) =>
      item.briefs.some((brief) =>
        ['ready', 'dispatched'].includes(brief.status)
      )
    ),
    rootLeaseLive: live.some(
      (execution) => execution.parentExecutionId === null
    ),
    lastChildFinishedAt:
      Math.max(
        0,
        ...executions.map((execution) => execution.finishedAt ?? 0)
      ) || null,
    completedAt,
    failedAt,
    declaredWait: work.find(
      (item) =>
        item.run?.declaredWait && item.run.declaredWait.expectedUntil > now
    )?.run?.declaredWait,
  })
  // An unfinished Milestone with recent completed work is a handoff, not a completed Milestone.
  if (
    work.some((item) => item.untrackedActivityAt != null) &&
    !executions.length
  ) {
    classification.state = 'needs-attention'
    classification.reason = 'Delivery activity without an execution record'
    classification.homeVisible = false
    classification.attentionVisible = true
  }
  if (
    !work.length &&
    scope.lastCompletedIssue &&
    now - scope.lastCompletedIssue.completedAt <= HANDOFF_GRACE_SECONDS &&
    scope.nextIssue
  ) {
    classification.state = 'handoff'
    classification.homeVisible = true
    classification.attentionVisible = false
    classification.reason = 'Recent Issue completion; next Issue is ready'
  }
  scope.lifecycle = {
    state: classification.state,
    reason: classification.reason,
    startedAt:
      Math.min(
        ...work.flatMap((item) =>
          item.run?.startedAt ? [item.run.startedAt] : []
        )
      ) || null,
    lastActivityAt,
    completedAt,
    failedAt,
    contested: work.some(
      (item) =>
        item.activeExecutions.filter(
          (execution) =>
            execution.presence?.state === 'live' &&
            execution.parentExecutionId === null
        ).length > 1
    ),
  }
  if (!Number.isFinite(scope.lifecycle.startedAt))
    scope.lifecycle.startedAt = null
  scope.presence = {
    ...scope.presence,
    state: live.length
      ? 'live'
      : executions.some((execution) => execution.presence?.state === 'recent')
        ? 'recent'
        : 'offline',
    liveAgentCount: live.length,
    liveRunCount: work.filter(
      (item) => item.run && item.presence?.state === 'live'
    ).length,
    lastActivityAt,
    basis: executions.some((execution) => execution.presence?.basis === 'lease')
      ? 'lease'
      : executions.length
        ? 'activity'
        : 'none',
    recentAgentCount: executions.filter(
      (execution) => execution.presence?.state === 'recent'
    ).length,
    queuedAgentCount: executions.filter(
      (execution) => execution.status === 'queued'
    ).length,
    staleAgentCount: executions.filter(
      (execution) => execution.presence?.state === 'stale'
    ).length,
    quietSince:
      live.length &&
      work.every(
        (item) =>
          item.meaningfulActivityAt != null &&
          now - item.meaningfulActivityAt >= QUIET_HINT_AFTER_SECONDS
      )
        ? Math.max(...work.map((item) => item.meaningfulActivityAt ?? 0))
        : null,
  }
  scope.currentWork = work.slice(0, 3)
  scope.executions = executions
  scope.briefs = work.flatMap((item) => item.briefs)
  scope.recentEvents = work
    .flatMap((item) => item.recentEvents ?? [])
    .sort((a, b) => b.at - a.at || a.id.localeCompare(b.id))
    .slice(0, 5)
  scope.currentWorkHasMore = work.length > 3
  log.debug(
    {
      scopeKind: scope.scope.kind,
      scopeId: scope.scope.id,
      projectId: scope.project.id,
      lifecycleState: classification.state,
      classificationReason: classification.reason,
      liveAgentCount: live.length,
      recentAgentCount: scope.presence.recentAgentCount,
      staleAgentCount: scope.presence.staleAgentCount,
      latestActivityAgeSeconds:
        lastActivityAt == null ? null : Math.max(0, now - lastActivityAt),
      presenceBasis: scope.presence.basis,
    },
    'live_delivery_classified'
  )
  return { scope: activeDeliveryScopeSchema.parse(scope), classification }
}
