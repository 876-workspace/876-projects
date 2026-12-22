import { beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  AutomationEventRow,
  AutomationRuleRow,
} from '../../modules/automation/automation.serializers.js'
import {
  INTEGRATION_ACTOR,
  processDevelopmentEvent,
  type DevelopmentDeps,
  type RunRecord,
} from '../development-automation.js'

const {
  tenantsMock,
  issuesRepoMock,
  issueLinksMock,
  workStructureMock,
  layoutsMock,
  workflowsMock,
  collaborationMock,
  automationRepoMock,
  devLinksMock,
  txMock,
} = vi.hoisted(() => {
  const tx = {
    // The Issue belongs to no Plan phase, so closing it completes no Run step.
    transactionClient: { planPhaseIssue: { findMany: async () => [] } },
    retrieveIssueForUpdate: vi.fn(),
    updateIssue: vi.fn(),
    createEvent: vi.fn(),
  }
  return {
    tenantsMock: {
      resolveTenant: vi.fn(),
    },
    issuesRepoMock: {
      retrieve: vi.fn(),
      retrieveByIdentifier: vi.fn(),
      getBatchEnrichment: vi.fn(),
      getBranchFormat: vi.fn(async () => '{identifier}-{slug}'),
      transaction: vi.fn(async (cb: (t: typeof tx) => Promise<unknown>) =>
        cb(tx)
      ),
      createIssueTransaction: vi.fn(() => tx),
      // The Issue has no predecessors, so no dependency order applies.
      readDependencyOrderChecks: vi.fn(async () => null),
    },
    issueLinksMock: {
      summarizeLinks: vi.fn(async () => new Map()),
    },
    workStructureMock: {
      listWorkflowStates: vi.fn(),
      resolveWorkflowStateByKey: vi.fn(),
      resolveWorkItemTypeByKey: vi.fn(),
      getIssueStructure: vi.fn(async () => ({
        goal: null,
        taskList: null,
        cycle: null,
        customFields: {},
      })),
      listCustomFields: vi.fn(async () => []),
      listCustomFieldValues: vi.fn(async () => []),
      listCustomFieldValuesForTenant: vi.fn(async () => []),
    },
    layoutsMock: {
      enforceLayoutRules: vi.fn(async () => ({ error: null })),
    },
    workflowsMock: {
      checkTransition: vi.fn(async () => ({ error: null })),
    },
    collaborationMock: {
      ensureFollows: vi.fn(async () => undefined),
      ensureFollowsForTenant: vi.fn(async () => undefined),
      notifyMentionedUsers: vi.fn(async () => undefined),
      mentionedUserIds: vi.fn(() => []),
    },
    automationRepoMock: {
      findDevelopmentRun: vi.fn(async () => null),
      recordRun: vi.fn(async () => undefined),
      appendOutboxEvent: vi.fn(async () => undefined),
    },
    devLinksMock: {
      listLinkedPullRequests: vi.fn(async () => [] as any[]),
    },
    txMock: tx,
  }
})

vi.mock('../../modules/tenants/index.js', () => tenantsMock)
vi.mock('../../modules/issues/issues.repository.js', () => issuesRepoMock)
vi.mock('../../modules/issues/issue-links.service.js', () => issueLinksMock)
vi.mock('../../modules/work-structure/index.js', () => workStructureMock)
vi.mock('../../modules/layouts/index.js', () => layoutsMock)
vi.mock('../../modules/workflows/index.js', () => workflowsMock)
vi.mock('../../modules/releases/index.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../modules/releases/index.js')>()),
  shippedStateForIssues: vi.fn(async () => new Map()),
}))
vi.mock(
  '../../modules/issue-claims/issue-claim.reads.js',
  async (importOriginal) => ({
    ...(await importOriginal<
      typeof import('../../modules/issue-claims/issue-claim.reads.js')
    >()),
    liveClaimsForIssues: vi.fn(async () => new Map()),
  })
)
vi.mock('../../modules/collaboration/index.js', () => collaborationMock)
vi.mock('../../modules/automation/index.js', () => ({
  appendOutboxEvent: automationRepoMock.appendOutboxEvent,
}))
vi.mock('../../modules/automation/automation.repository.js', () => ({
  findDevelopmentRun: automationRepoMock.findDevelopmentRun,
  recordRun: automationRepoMock.recordRun,
  computeRetryDelaySeconds: vi.fn(() => 30),
  MAX_EVENT_ATTEMPTS: 5,
  recordEventAttempt: vi.fn(),
  markEventProcessed: vi.fn(),
  claimEvents: vi.fn(),
  findRun: vi.fn(),
  listRules: vi.fn(),
}))
vi.mock('../../modules/development-links/index.js', () => devLinksMock)

import { buildDevelopmentDeps } from '../development-automation.deps.js'
import { executeAutomationAction } from '../automation.js'

const CATEGORY: Record<string, string> = {
  todo: 'unstarted',
  'in-progress': 'started',
  done: 'completed',
  canceled: 'canceled',
  backlog: 'backlog',
}

function harness(
  overrides: {
    status?: string
    assignee?: string | null
    linked?: Array<{ id: string; tier: string | null; state: string }>
    mapped?: Record<string, string>
    existingRuns?: Array<{
      ruleId: string
      deliveryId: string
      issueId: string
      status: string
    }>
  } = {}
) {
  const runs: RunRecord[] = []
  const executed: Array<{ action: unknown; ruleId: string; actor?: string }> =
    []
  const stored = [...(overrides.existingRuns ?? [])]
  const deps: DevelopmentDeps = {
    loadIssue: async () => ({
      statusKey: overrides.status ?? 'in-progress',
      category: CATEGORY[overrides.status ?? 'in-progress']!,
      assigneeUserId: overrides.assignee ?? null,
    }),
    categoryOfState: async (_org, key) => CATEGORY[key] ?? null,
    linkedPullRequests: async () => overrides.linked ?? [],
    resolveUserByGitHubId: async (_t, id) => overrides.mapped?.[id] ?? null,
    execute: vi.fn(async (action, ruleId) => {
      executed.push({ action, ruleId })
      return { ok: true as const }
    }),
    findRun: async (ruleId, deliveryId, issueId) =>
      stored.find(
        (r) =>
          r.ruleId === ruleId &&
          r.deliveryId === deliveryId &&
          r.issueId === issueId
      ) ?? null,
    recordRun: async (run) => {
      runs.push(run)
      stored.push({
        ruleId: run.ruleId,
        deliveryId: run.deliveryId,
        issueId: run.issueId,
        status: run.status,
      })
    },
  }
  return { deps, runs, executed }
}

const rule = (overrides: Record<string, unknown> = {}): AutomationRuleRow =>
  ({
    id: 'rule_1',
    tenantId: 't1',
    projectId: null,
    name: 'r',
    enabled: true,
    trigger: 'development.pull-request.merged',
    conditions: [],
    webhookSecret: null,
    mode: 'active',
    priority: 0,
    teamId: null,
    developmentConditions: {},
    createdAt: 1,
    updatedAt: 1,
    actions: [{ type: 'set-field', fieldKey: 'state', value: 'done' }],
    ...overrides,
  }) as AutomationRuleRow

const event = (
  payload: Record<string, unknown> = {},
  type = 'development.pull-request.merged'
): AutomationEventRow =>
  ({
    id: 'evt_1',
    tenantId: 't1',
    type,
    subjectType: 'work-item',
    subjectId: 'iss_1',
    payload: {
      organizationId: 'org',
      issueId: 'iss_1',
      projectId: 'prj',
      tier: 'closing',
      codePullRequestId: 'pr_a',
      deliveryId: 'd1',
      ...payload,
    },
    causationDepth: 0,
    attempts: 0,
    claimedAt: null,
    processedAt: null,
    createdAt: 1,
  }) as AutomationEventRow

describe('processDevelopmentEvent', () => {
  it('moves the Issue forward through the executor and records a succeeded run', async () => {
    const h = harness()
    const counts = await processDevelopmentEvent(event(), [rule()], h.deps)
    expect(counts.succeeded).toBe(1)
    expect(h.executed).toHaveLength(1)
    expect(h.runs[0]).toMatchObject({
      status: 'succeeded',
      deliveryId: 'd1',
      issueId: 'iss_1',
    })
    expect(h.runs[0]!.selectedReason).toContain('workspace')
  })

  it('is idempotent for a duplicate delivery', async () => {
    const h = harness()
    await processDevelopmentEvent(event(), [rule()], h.deps)
    const again = await processDevelopmentEvent(
      { ...event(), id: 'evt_2' },
      [rule()],
      h.deps
    )
    expect(again.succeeded).toBe(0)
    expect(h.executed).toHaveLength(1)
  })

  it('retries a failed run', async () => {
    const h = harness({
      existingRuns: [
        {
          ruleId: 'rule_1',
          deliveryId: 'd1',
          issueId: 'iss_1',
          status: 'failed',
        },
      ],
    })
    const counts = await processDevelopmentEvent(event(), [rule()], h.deps)
    expect(counts.succeeded).toBe(1)
  })

  it('writes SHADOW_ONLY and changes nothing for a shadow rule', async () => {
    const h = harness()
    const counts = await processDevelopmentEvent(
      event(),
      [rule({ mode: 'shadow' })],
      h.deps
    )
    expect(counts.shadow).toBe(1)
    expect(h.executed).toHaveLength(0)
    expect(h.runs[0]).toMatchObject({ status: 'SHADOW_ONLY', skipReason: null })
  })

  it('reports in shadow what the guard would have skipped', async () => {
    const h = harness({ status: 'done' })
    await processDevelopmentEvent(event(), [rule({ mode: 'shadow' })], h.deps)
    expect(h.runs[0]).toMatchObject({ status: 'SHADOW_ONLY' })
    expect(h.runs[0]!.skipReason).toContain('not-forward')
  })

  it('runs the active and shadow selections independently', async () => {
    const h = harness()
    const counts = await processDevelopmentEvent(
      event(),
      [rule(), rule({ id: 'rule_2', mode: 'shadow', projectId: 'prj' })],
      h.deps
    )
    expect(counts).toMatchObject({ succeeded: 1, shadow: 1 })
    expect(h.executed.map((e) => e.ruleId)).toEqual(['rule_1'])
  })

  it('skips with a reason when the Issue is already done or earlier-targeted', async () => {
    const done = harness({ status: 'done' })
    await processDevelopmentEvent(event(), [rule()], done.deps)
    expect(done.executed).toHaveLength(0)
    expect(done.runs[0]).toMatchObject({ status: 'skipped' })
    expect(done.runs[0]!.skipReason).toBe(
      'state:not-forward:completed->completed'
    )
    const started = harness({ status: 'in-progress' })
    await processDevelopmentEvent(
      event(),
      [
        rule({
          actions: [{ type: 'set-field', fieldKey: 'state', value: 'todo' }],
        }),
      ],
      started.deps
    )
    expect(started.runs[0]!.skipReason).toContain('not-forward')
  })

  it('never moves a canceled Issue', async () => {
    const h = harness({ status: 'canceled' })
    await processDevelopmentEvent(event(), [rule()], h.deps)
    expect(h.runs[0]).toMatchObject({
      status: 'skipped',
      skipReason: 'state:issue-canceled',
    })
  })

  it('gates a merge on other open closing PRs, in both merge orders', async () => {
    const first = harness({
      linked: [
        { id: 'pr_a', tier: 'closing', state: 'merged' },
        { id: 'pr_b', tier: 'closing', state: 'open' },
      ],
    })
    await processDevelopmentEvent(
      event({ codePullRequestId: 'pr_a' }),
      [rule()],
      first.deps
    )
    expect(first.executed).toHaveLength(0)
    expect(first.runs[0]!.skipReason).toBe(
      'state:other-closing-pull-requests-open:1'
    )
    const second = harness({
      linked: [
        { id: 'pr_a', tier: 'closing', state: 'merged' },
        { id: 'pr_b', tier: 'closing', state: 'merged' },
      ],
    })
    await processDevelopmentEvent(
      event({ codePullRequestId: 'pr_b', deliveryId: 'd2' }),
      [rule()],
      second.deps
    )
    expect(second.executed).toHaveLength(1)
  })

  it('does not let a closed-unmerged PR block the merge', async () => {
    const h = harness({
      linked: [
        { id: 'pr_a', tier: 'closing', state: 'merged' },
        { id: 'pr_b', tier: 'closing', state: 'closed' },
      ],
    })
    await processDevelopmentEvent(event(), [rule()], h.deps)
    expect(h.executed).toHaveLength(1)
  })

  it('applies the highest-precedence rule only, and a no-action rule records a skip', async () => {
    const h = harness()
    await processDevelopmentEvent(
      event(),
      [
        rule(),
        rule({
          id: 'quiet',
          projectId: 'prj',
          actions: [{ type: 'no-action' }],
        }),
      ],
      h.deps
    )
    expect(h.executed).toHaveLength(0)
    expect(h.runs[0]).toMatchObject({
      ruleId: 'quiet',
      status: 'skipped',
      skipReason: 'no-action-rule',
    })
  })

  it('does not complete from a non-closing or relation link', async () => {
    const nonClosing = harness()
    await processDevelopmentEvent(
      event({ tier: 'non-closing' }),
      [rule()],
      nonClosing.deps
    )
    expect(nonClosing.runs[0]!.skipReason).toBe('tier-non-closing')
    const relation = harness()
    await processDevelopmentEvent(
      event({ tier: 'relation' }, 'development.pull-request.opened'),
      [rule({ trigger: 'development.pull-request.opened' })],
      relation.deps
    )
    expect(relation.runs[0]!.skipReason).toBe('tier-relation')
  })

  describe('assign on start', () => {
    const assignRule = rule({
      trigger: 'development.branch.created',
      actions: [{ type: 'assign-github-actor' }],
    })
    const branch = (payload: Record<string, unknown>) =>
      event(payload, 'development.branch.created')

    it('assigns the mapped GitHub user as a plain assign', async () => {
      const h = harness({ mapped: { '42': 'usr_7' } })
      await processDevelopmentEvent(
        branch({ actorGithubUserId: '42' }),
        [assignRule],
        h.deps
      )
      expect(h.executed[0]!.action).toEqual({ type: 'assign', userId: 'usr_7' })
    })
    it('skips with a reason when the GitHub user is unmapped, never guessing', async () => {
      const h = harness({ mapped: {} })
      await processDevelopmentEvent(
        branch({ actorGithubUserId: '42' }),
        [assignRule],
        h.deps
      )
      expect(h.executed).toHaveLength(0)
      expect(h.runs[0]).toMatchObject({
        status: 'skipped',
        skipReason: 'assign:github-user-unmapped',
      })
    })
    it('keeps an existing assignee unless told to overwrite', async () => {
      const keep = harness({ assignee: 'usr_1', mapped: { '42': 'usr_7' } })
      await processDevelopmentEvent(
        branch({ actorGithubUserId: '42' }),
        [assignRule],
        keep.deps
      )
      expect(keep.runs[0]!.skipReason).toBe('assign:already-assigned')
      const overwrite = harness({
        assignee: 'usr_1',
        mapped: { '42': 'usr_7' },
      })
      await processDevelopmentEvent(
        branch({ actorGithubUserId: '42' }),
        [
          rule({
            trigger: 'development.branch.created',
            actions: [{ type: 'assign-github-actor', overwrite: true }],
          }),
        ],
        overwrite.deps
      )
      expect(overwrite.executed).toHaveLength(1)
    })
    it('assigns the creating Projects user directly for create-branch', async () => {
      const h = harness()
      await processDevelopmentEvent(
        branch({ actorUserId: 'usr_9' }),
        [assignRule],
        h.deps
      )
      expect(h.executed[0]!.action).toEqual({ type: 'assign', userId: 'usr_9' })
    })
  })

  describe('integration with real Issue service and INTEGRATION_ACTOR', () => {
    beforeEach(() => {
      vi.clearAllMocks()
      tenantsMock.resolveTenant.mockResolvedValue({
        id: 't1',
        organizationId: 'org',
      })
      const baseIssueRow = {
        id: 'iss_1',
        tenantId: 't1',
        projectId: 'prj',
        teamId: null,
        number: 1,
        identifier: 'PRJ-1',
        title: 'Ship parity',
        description: null,
        contentFormat: 'markdown',
        contentJson: null,
        contentSchemaVersion: null,
        status: 'in-progress',
        priority: 'medium',
        typeKey: 'task',
        workKind: 'deliverable',
        assigneeUserId: null,
        creatorUserId: 'usr_1',
        actorType: 'user',
        actorId: 'usr_1',
        parentIssueId: null,
        goalId: null,
        taskListId: null,
        cycleId: null,
        releaseId: null,
        estimate: null,
        sortOrder: 0,
        subIssueSortOrder: 0,
        dueDate: null,
        scheduledStart: null,
        scheduledEnd: null,
        scheduleConstraintType: null,
        scheduleConstraintDate: null,
        clientVisible: false,
        revision: 1,
        startedAt: 1700000000n,
        completedAt: null,
        canceledAt: null,
        archivedAt: null,
        deletedAt: null,
        createdAt: 1700000000n,
        updatedAt: 1700000000n,
        project: { key: 'PRJ' },
      }
      issuesRepoMock.retrieve.mockResolvedValue(baseIssueRow)
      issuesRepoMock.getBatchEnrichment.mockResolvedValue(
        new Map([['iss_1', { labels: [], commentCount: 0, subIssueCount: 0 }]])
      )
      txMock.retrieveIssueForUpdate.mockResolvedValue(baseIssueRow)
      txMock.updateIssue.mockResolvedValue({
        ...baseIssueRow,
        status: 'done',
        completedAt: 1700000100n,
        revision: 2,
      })
      workStructureMock.listWorkflowStates.mockResolvedValue({
        data: [
          { key: 'in-progress', category: 'started', archivedAt: null },
          { key: 'done', category: 'completed', archivedAt: null },
        ],
        error: null,
      })
      workStructureMock.resolveWorkflowStateByKey.mockImplementation(
        async (_t: string, key: string) =>
          key === 'done'
            ? { id: 'wfs_done', key: 'done', category: 'completed' }
            : { id: 'wfs_ip', key: 'in-progress', category: 'started' }
      )
      workStructureMock.resolveWorkItemTypeByKey.mockResolvedValue({
        id: 'wit_task',
        key: 'task',
        hierarchyLevel: 1,
      })
      devLinksMock.listLinkedPullRequests.mockResolvedValue([
        { id: 'pr_a', tier: 'closing', state: 'merged' },
      ])
    })

    it('transitions the Issue through the real Issue service using INTEGRATION_ACTOR', async () => {
      const evt = event()
      const deps = buildDevelopmentDeps(executeAutomationAction as never, evt)
      const counts = await processDevelopmentEvent(evt, [rule()], deps)

      expect(counts).toEqual({
        succeeded: 1,
        failed: 0,
        skipped: 0,
        shadow: 0,
      })
      expect(txMock.updateIssue).toHaveBeenCalledWith(
        'iss_1',
        expect.objectContaining({
          status: 'done',
        })
      )
      expect(txMock.createEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          issueId: 'iss_1',
          type: 'status-changed',
          fromValue: 'in-progress',
          toValue: 'done',
          actorType: INTEGRATION_ACTOR.type,
          actorId: INTEGRATION_ACTOR.id,
        })
      )
      expect(automationRepoMock.recordRun).toHaveBeenCalledWith(
        expect.objectContaining({
          ruleId: 'rule_1',
          issueId: 'iss_1',
          status: 'succeeded',
        })
      )
    })
  })
})
