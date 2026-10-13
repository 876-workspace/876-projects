import {
  activeDeliveryWorkSchema,
  activeDeliveryScopeSchema,
  type ActiveDeliveryWork,
} from '@876/projects/contracts'

export function liveWork(overrides: Partial<ActiveDeliveryWork> = {}) {
  const execution = {
    id: 'execution-1',
    role: 'implementer',
    status: 'running',
    modelKey: 'gpt-6-sol',
    rawModelIdentifier: null,
    harnessKey: 'codex-cli',
    routeKey: null,
    startedAt: 900,
    lastActivityAt: 970,
    sessionLastSeenAt: null,
    presence: {
      state: 'live',
      lastActivityAt: 970,
      ageSeconds: 30,
      expiresAt: 1030,
    },
    reportStatus: null,
    harnessSessionId: null,
  } as const
  return activeDeliveryWorkSchema.parse({
    object: 'projects.active-delivery-work',
    issue: {
      id: 'issue-1',
      identifier: 'PROJ-1',
      title: 'Dashboard work',
      status: 'in-progress',
      assigneeUserId: null,
    },
    project: { id: 'project-1', key: 'PROJ', name: 'Projects' },
    run: {
      id: 'run-1',
      number: 1,
      title: 'Implement Home',
      status: 'implementing',
      strategy: 'direct',
      startedAt: 900,
      harnessSessionId: null,
      executionPattern: 'direct',
      baseRevision: null,
      result: null,
      completionSummary: null,
    },
    currentStep: null,
    orchestrator: null,
    activeExecutions: [execution],
    branch: null,
    latestActivity: { type: null, at: 970 },
    presence: {
      state: 'live',
      lastActivityAt: 970,
      ageSeconds: 30,
      expiresAt: 1030,
    },
    taskCounts: {
      total: 0,
      pending: 0,
      inProgress: 0,
      blocked: 0,
      completed: 0,
      canceled: 0,
      skipped: 0,
      failed: 0,
    },
    verification: { passed: 0, failed: 0, pending: 0, skipped: 0 },
    harnessSession: null,
    developmentLinks: [],
    blocked: false,
    ...overrides,
  })
}

export function liveScope() {
  const work = liveWork()
  return activeDeliveryScopeSchema.parse({
    object: 'active-delivery-scope',
    scope: {
      kind: 'milestone',
      id: 'milestone-1',
      key: 'live-delivery',
      title: 'Truthful Live Delivery Tracking',
      status: 'active',
    },
    project: work.project,
    deliveryState: 'active',
    lifecycle: {
      state: 'live',
      reason: 'Observed lease',
      startedAt: 900,
      lastActivityAt: 970,
      completedAt: null,
      failedAt: null,
      contested: false,
    },
    presence: {
      state: 'live',
      basis: 'lease',
      liveAgentCount: 1,
      liveRunCount: 1,
      lastActivityAt: 970,
    },
    progress: {
      issueTotal: 7,
      issueCompleted: 4,
      issueActive: 2,
      issueBlocked: 0,
      percent: 57,
    },
    currentWork: [work],
    currentWorkHasMore: false,
    lastCompletedIssue: null,
    nextIssue: null,
    cycle: null,
    latestActivityAt: 970,
  })
}
