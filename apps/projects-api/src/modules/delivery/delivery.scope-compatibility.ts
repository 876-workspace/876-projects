import type { ActiveDeliveryScope } from '@876/projects/contracts'

/** One-release projection for cached clients whose scope schemas reject new keys. */
export function legacyDeliveryScope(scope: ActiveDeliveryScope) {
  return {
    object: scope.object,
    scope: scope.scope,
    project: {
      id: scope.project.id,
      key: scope.project.key,
      name: scope.project.name,
    },
    deliveryState: scope.deliveryState,
    presence: {
      state: scope.presence.state,
      liveAgentCount: scope.presence.liveAgentCount,
      liveRunCount: scope.presence.liveRunCount,
      lastActivityAt: scope.presence.lastActivityAt,
    },
    progress: {
      issueTotal: scope.progress.issueTotal,
      issueCompleted: scope.progress.issueCompleted,
      issueActive: scope.progress.issueActive,
      issueBlocked: scope.progress.issueBlocked,
      percent: scope.progress.percent,
    },
    currentWork: scope.currentWork,
    currentWorkHasMore: scope.currentWorkHasMore,
    lastCompletedIssue: scope.lastCompletedIssue,
    nextIssue: scope.nextIssue,
    cycle: scope.cycle,
    latestActivityAt: scope.latestActivityAt,
  }
}
