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

/**
 * Takeover shape: a current orchestrator with one live subagent plus
 * completed, failed, and canceled previous attempts. Statuses come from
 * the record (status, finishedAt, displayState) — never inferred.
 */
export function liveWorkWithAttempts() {
  const base = {
    role: 'implementer',
    modelKey: 'gpt-6-sol',
    rawModelIdentifier: null,
    harnessKey: 'codex-cli',
    routeKey: null,
    startedAt: 800,
    lastActivityAt: 970,
    sessionLastSeenAt: null,
    reportStatus: null,
    harnessSessionId: null,
    // Mirror activeExecutionSummarySchema defaults: liveWork() overrides are
    // typed as contract output, where defaulted fields are required.
    parentExecutionId: null,
    delegationDepth: null,
    briefId: null,
    finishedAt: null,
    harnessVersion: null,
    controllerHarnessKey: null,
    runtimeConfiguration: null,
    leaseObservedAt: null,
    lastServerActivityAt: null,
    modelName: null,
    harnessName: null,
    modelIconKey: null,
    harnessIconKey: null,
    attributionResolution: 'unknown',
    modelProviderKey: null,
  } as const
  const livePresence = {
    state: 'live',
    lastActivityAt: 970,
    ageSeconds: 30,
    expiresAt: 1030,
  } as const
  const pastPresence = (at: number) =>
    ({
      state: 'offline',
      lastActivityAt: at,
      ageSeconds: null,
      expiresAt: null,
    }) as const
  return liveWork({
    orchestrator: {
      ...base,
      id: 'exec-root',
      role: 'orchestrator',
      status: 'running',
      presence: livePresence,
    },
    activeExecutions: [
      {
        ...base,
        id: 'exec-child',
        parentExecutionId: 'exec-root',
        status: 'running',
        rawModelIdentifier: 'gpt-6.1-sol',
        modelKey: null,
        presence: livePresence,
      },
      {
        ...base,
        id: 'exec-done',
        status: 'completed',
        finishedAt: 950,
        lastActivityAt: 950,
        presence: pastPresence(950),
        displayState: {
          state: 'completed',
          reasonCode: 'execution-completed',
          evidence: [],
        },
      },
      {
        ...base,
        id: 'exec-failed',
        status: 'failed',
        finishedAt: 940,
        lastActivityAt: 940,
        presence: pastPresence(940),
        displayState: {
          state: 'failed',
          reasonCode: 'execution-failed',
          evidence: [],
        },
      },
      {
        ...base,
        id: 'exec-canceled',
        status: 'canceled',
        finishedAt: 930,
        lastActivityAt: 930,
        presence: pastPresence(930),
        displayState: {
          state: 'canceled',
          reasonCode: 'execution-canceled',
          evidence: [],
        },
      },
    ],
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
