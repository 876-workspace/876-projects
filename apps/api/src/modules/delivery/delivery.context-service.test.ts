import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  EXECUTION_STATUSES,
  type TrackingHealthResult,
} from '@876/projects/contracts'
import type { Request, Response } from 'express'

import { errorHandler } from '../../http/error-handler.js'

const mocks = vi.hoisted(() => ({
  tenants: { resolveTenant: vi.fn() },
  issues: { retrieve: vi.fn() },
  delivery: {
    requireDeliveryEnabled: vi.fn(),
    resolveRun: vi.fn(),
  },
  repository: {
    listStepsByRun: vi.fn(),
    listExecutionsByRun: vi.fn(),
    listCriteriaByIssue: vi.fn(),
    listChecksByRun: vi.fn(),
    listCompletionReportsByRun: vi.fn(),
    getCompletionRequirements: vi.fn(),
    getHarnessSessionMetadata: vi.fn(),
  },
  developmentLinks: { list: vi.fn() },
  docs: {
    docsDebtForRun: vi.fn(async () => ({
      blocked: 0,
      oldestBlockedAt: null,
      tier1Unresolved: [],
    })),
  },
  software: { softwareModuleEnabled: vi.fn(async () => true) },
  runTasks: { listRunTasks: vi.fn() },
  wiki: { getPlan: vi.fn() },
  completion: {
    resolveHardCompletionBlockers: vi.fn(),
    resolveTrackingHealth: vi.fn((): TrackingHealthResult => ({
      status: 'complete',
      requirements: [],
      summary: {
        satisfied: 0,
        notRequired: 0,
        pending: 0,
        missing: 0,
        failed: 0,
        unavailable: 0,
      },
    })),
    resolveTrackingRequirements: vi.fn(() => []),
  },
  serializers: { serializeExecution: vi.fn((row: unknown) => row) },
}))

vi.mock('../tenants/index.js', () => mocks.tenants)
vi.mock('../issues/index.js', () => mocks.issues)
vi.mock('./delivery.service.js', () => mocks.delivery)
vi.mock('./delivery.repository.js', () => mocks.repository)
vi.mock('../development-links/index.js', () => mocks.developmentLinks)
vi.mock('../docs/index.js', () => mocks.docs)
vi.mock('../software/index.js', () => mocks.software)
vi.mock('../run-tasks/index.js', () => mocks.runTasks)
vi.mock('./delivery.plan-doc-service.js', () => mocks.wiki)
vi.mock('./delivery.completion.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./delivery.completion.js')>()),
  ...mocks.completion,
}))
vi.mock('./delivery.serializers.js', () => mocks.serializers)

const { getCompactRunContext } = await import('./delivery.context-service.js')

const run = {
  id: 'imprun_1',
  tenantId: 'ten_1',
  issueId: 'iss_1',
  projectId: 'prj_1',
  number: 1,
  title: 'Compact run',
  status: 'implementing',
  strategy: 'direct',
  workingBranch: 'feature/compact-context',
  harnessSessionId: 'hses_1',
  executionPattern: 'direct',
  baseRevision: 'abc123',
  planId: 'wpg_1',
  planRevisionId: 'wrev_1',
}
const issue = {
  labels: [],
  id: 'iss_1',
  identifier: 'PROJ-1',
  title: 'Compact context',
  status: 'in-progress',
  assigneeUserId: null,
  goal: null,
  description: 'SECRET_ISSUE_DESCRIPTION',
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.tenants.resolveTenant.mockResolvedValue({ id: 'ten_1' })
  mocks.delivery.requireDeliveryEnabled.mockResolvedValue(null)
  mocks.delivery.resolveRun.mockResolvedValue({ data: run, error: null })
  mocks.issues.retrieve.mockResolvedValue({ data: issue, error: null })
  mocks.repository.listStepsByRun.mockResolvedValue([
    {
      id: 'impstp_1',
      key: 'implementation',
      title: 'Implementation',
      descriptionMarkdown: 'SECRET_PHASE_DESCRIPTION',
      kind: 'goal',
      status: 'running',
      objectiveMarkdown: 'Ship the foundation.',
      position: 0,
    },
    {
      id: 'impstp_2',
      key: 'verification',
      title: 'Verification',
      descriptionMarkdown: 'SECRET_VERIFICATION_STEP_DESCRIPTION',
      kind: null,
      status: 'ready',
      objectiveMarkdown: 'Verify the live implementation.',
      position: 1,
    },
  ])
  mocks.repository.listExecutionsByRun.mockResolvedValue([
    {
      id: 'agex_1',
      role: 'implementer',
      status: 'running',
      parentExecutionId: null,
      modelKey: null,
      rawModelIdentifier: 'GPT-6',
      harnessKey: 'codex',
      harnessSessionId: 'hses_1',
      startedAt: 100,
      finishedAt: null,
      reportSummary: 'Still working.',
      reportMarkdown: 'SECRET_EXECUTION_REPORT',
    },
  ])
  mocks.repository.listCriteriaByIssue.mockResolvedValue([])
  mocks.repository.listChecksByRun.mockResolvedValue([])
  mocks.repository.listCompletionReportsByRun.mockResolvedValue([])
  mocks.repository.getCompletionRequirements.mockResolvedValue({
    taskAttempts: [],
    policy: null,
  })
  mocks.repository.getHarnessSessionMetadata.mockResolvedValue(null)
  mocks.developmentLinks.list.mockResolvedValue({ data: [], error: null })
  mocks.runTasks.listRunTasks.mockResolvedValue({
    data: [
      {
        status: 'completed',
        title: 'Project native work into semantic Tasks',
        description: 'SECRET_TASK_DESCRIPTION',
        runAttempt: { status: 'in-progress' },
      },
    ],
    error: null,
  })
  mocks.wiki.getPlan.mockResolvedValue({
    data: {
      id: 'wpg_1',
      title: 'Plan',
      summary: 'Keep existing Delivery clients working.',
      status: 'active',
      revisionCount: 3,
      body: 'SECRET_PLAN_BODY',
    },
    error: null,
  })
  mocks.completion.resolveHardCompletionBlockers.mockReturnValue([])
  mocks.serializers.serializeExecution.mockImplementation((row) => row)
})

describe('compact run context', () => {
  it('returns summaries and counts without issue, step, task, plan, or report bodies', async () => {
    const result = await getCompactRunContext('org_1', 'imprun_1')

    expect(result.error).toBeNull()
    expect(result.data).toMatchObject({
      issue: { id: 'iss_1', identifier: 'PROJ-1' },
      run: { id: 'imprun_1', harnessSessionId: 'hses_1' },
      plan: {
        id: 'wpg_1',
        summary: 'Keep existing Delivery clients working.',
        revisionCount: 3,
      },
      goal: null,
      steps: [
        {
          id: 'impstp_1',
          key: 'implementation',
          objectiveMarkdown: 'Ship the foundation.',
        },
        {
          id: 'impstp_2',
          key: 'verification',
          objectiveMarkdown: 'Verify the live implementation.',
        },
      ],
      taskCounts: { total: 1, inProgress: 1, completed: 0 },
      executions: [{ id: 'agex_1', summary: 'Still working.' }],
    })
    expect(result.data).not.toHaveProperty('goals')

    const serialized = JSON.stringify(result.data)
    for (const secret of [
      'SECRET_ISSUE_DESCRIPTION',
      'SECRET_STEP_DESCRIPTION',
      'SECRET_VERIFICATION_STEP_DESCRIPTION',
      'SECRET_TASK_DESCRIPTION',
      'SECRET_PLAN_BODY',
      'SECRET_EXECUTION_REPORT',
    ])
      expect(serialized).not.toContain(secret)
    expect(serialized).not.toContain('reportMarkdown')
    expect(serialized).not.toContain('descriptionMarkdown')
  })

  it('counts failed run attempts independently of canonical task status', async () => {
    mocks.runTasks.listRunTasks.mockResolvedValue({
      data: [
        {
          title: 'Verify native checklist projection',
          status: 'completed',
          runAttempt: { status: 'failed' },
        },
      ],
      error: null,
    })
    const result = await getCompactRunContext('org_1', 'imprun_1')
    expect(result.data?.taskCounts).toMatchObject({
      total: 1,
      failed: 1,
      completed: 0,
    })
  })

  it('includes a bounded Goal summary from the Issue goal', async () => {
    mocks.issues.retrieve.mockResolvedValueOnce({
      data: {
        ...issue,
        goal: {
          id: 'ms_1',
          key: 'goal-workspace-v1',
          name: 'Goal Workspace & Progressive Software Planning V1',
        },
      },
      error: null,
    })

    const result = await getCompactRunContext('org_1', 'imprun_1')

    expect(result.data?.goal).toEqual({
      id: 'ms_1',
      key: 'goal-workspace-v1',
      name: 'Goal Workspace & Progressive Software Planning V1',
    })
  })

  it('includes only the structured Work Intent and tracking warnings from session metadata', async () => {
    mocks.repository.getHarnessSessionMetadata.mockResolvedValue({
      workIntent: {
        shape: 'feature',
        summary: 'Make active Runs visible with their workers.',
        projectId: 'prj_1',
        goalId: 'ms_1',
        issueId: 'iss_1',
      },
      trackingWarnings: [
        {
          code: 'projects/goal-membership-missing',
          message: 'The Issue is not assigned to its intended Goal.',
        },
      ],
      prompt: 'Do not copy this user prompt into context.',
    })

    const result = await getCompactRunContext('org_1', 'imprun_1')

    expect(result.data?.workIntent).toEqual({
      shape: 'feature',
      summary: 'Make active Runs visible with their workers.',
      projectId: 'prj_1',
      goalId: 'ms_1',
      issueId: 'iss_1',
    })
    expect(result.data?.trackingWarnings).toEqual([
      {
        code: 'projects/goal-membership-missing',
        message: 'The Issue is not assigned to its intended Goal.',
      },
    ])
    expect(JSON.stringify(result.data)).not.toContain(
      'Do not copy this user prompt'
    )
  })

  it('serializes under half the bytes of a representative full-context response', async () => {
    const compact = await getCompactRunContext('org_1', 'imprun_1')
    if (compact.error !== null) throw new Error('Expected compact context.')
    const fullContext = {
      issue: { ...issue, description: 'issue details '.repeat(800) },
      run,
      steps: [
        {
          ...mocks.repository.listStepsByRun.mock.results[0]?.value,
          descriptionMarkdown: 'Goal implementation detail '.repeat(300),
        },
      ],
      briefs: [{ bodyMarkdown: 'worker instructions '.repeat(500) }],
      decisions: [{ bodyMarkdown: 'Decision rationale '.repeat(200) }],
      dependencies: [],
      criteria: [],
      checks: [],
      executions: [
        {
          id: 'agex_1',
          role: 'implementer',
          status: 'running',
          modelKey: null,
          harnessKey: 'codex',
          reportMarkdown: 'Execution report '.repeat(1000),
        },
      ],
      developmentLinks: [],
      verification: {
        openChecks: [],
        openCriteria: [],
        failedChecks: [],
        pendingChecks: [],
      },
      markdown: 'Full handoff context '.repeat(1500),
    }
    const compactBytes = Buffer.byteLength(JSON.stringify(compact.data))
    const fullBytes = Buffer.byteLength(JSON.stringify(fullContext))
    expect(compactBytes).toBeLessThan(fullBytes / 2)
    expect(compact.data?.plan).toMatchObject({
      kind: 'implementation',
      webUrl: expect.stringContaining('/plans/'),
    })
    expect(compactBytes).toBeLessThan(2400)
    process.stdout.write(
      JSON.stringify({
        benchmark: 'compact-run-context',
        compactBytes,
        fullBytes,
      }) + '\n'
    )
  })

  it('does not let docs.gate blockers stop a Run from terminating', async () => {
    mocks.completion.resolveHardCompletionBlockers.mockReturnValue([
      { kind: 'docs-gate-contracts', ids: ['dobl_1'] },
      { kind: 'docs-gate-all', ids: ['dobl_2'] },
    ])
    const result = await getCompactRunContext('org_1', 'imprun_1')
    expect(result.data?.lifecycle.canTerminate).toBe(true)
    expect(result.data?.lifecycle.hardBlockers).toEqual([
      { kind: 'docs-gate-contracts', ids: ['dobl_1'] },
      { kind: 'docs-gate-all', ids: ['dobl_2'] },
    ])
    mocks.completion.resolveHardCompletionBlockers.mockReturnValue([
      { kind: 'docs-gate-contracts', ids: ['dobl_1'] },
      { kind: 'executions', ids: ['agex_1'] },
    ])
    const blocked = await getCompactRunContext('org_1', 'imprun_1')
    expect(blocked.data?.lifecycle.canTerminate).toBe(false)
  })

  it('exposes lifecycle termination and tracking health separately from verification facts', async () => {
    // The resolver result must actually appear in serialized output; mocks
    // alone are not coverage. This fails if the context drops trackingHealth.
    mocks.completion.resolveHardCompletionBlockers.mockReturnValue([
      { kind: 'executions', ids: ['agex_1'] },
    ])
    mocks.completion.resolveTrackingHealth.mockReturnValue({
      status: 'attention-required',
      requirements: [
        {
          kind: 'documentation',
          state: 'pending',
          reason: 'Documentation pending',
          relatedIds: ['imprun_1'],
        },
      ],
      summary: {
        satisfied: 1,
        notRequired: 0,
        pending: 1,
        missing: 0,
        failed: 0,
        unavailable: 0,
      },
    })
    mocks.repository.listChecksByRun.mockResolvedValue([
      { id: 'chk_fail', status: 'failed' },
      { id: 'chk_pend', status: 'pending' },
      { id: 'chk_pass', status: 'passed' },
    ])
    mocks.repository.listCriteriaByIssue.mockResolvedValue([
      { id: 'crit_open', status: 'pending' },
      { id: 'crit_done', status: 'passed' },
    ])
    const result = await getCompactRunContext('org_1', 'imprun_1')
    expect(result.error).toBeNull()
    expect(result.data?.lifecycle).toEqual({
      readiness: 'not-ready',
      canTerminate: false,
      hardBlockers: [{ kind: 'executions', ids: ['agex_1'] }],
    })
    expect(result.data?.trackingHealth.status).toBe('attention-required')
    expect(result.data?.trackingHealth.requirements).toHaveLength(1)
    expect(result.data?.trackingHealth.summary).toMatchObject({ pending: 1 })
    expect(result.data?.verification).toMatchObject({
      openChecks: expect.arrayContaining(['chk_fail', 'chk_pend']),
      failedChecks: ['chk_fail'],
      pendingChecks: ['chk_pend'],
      openCriteria: ['crit_open'],
    })
    expect(result.data?.verification).not.toHaveProperty('canComplete')
    expect(result.data?.verification).not.toHaveProperty('blockers')
  })
})

describe('compact run context over stored executions', () => {
  async function useRealSerializer() {
    const actual = await vi.importActual<
      typeof import('./delivery.serializers.js')
    >('./delivery.serializers.js')
    mocks.serializers.serializeExecution.mockImplementation((row) =>
      actual.serializeExecution(
        row as Parameters<typeof actual.serializeExecution>[0]
      )
    )
  }

  function storedExecution(id: string, overrides: Record<string, unknown>) {
    return {
      id,
      tenantId: 'ten_1',
      runId: 'imprun_1',
      stepId: null,
      briefId: null,
      parentExecutionId: null,
      sourceRef: null,
      harnessSessionId: null,
      modelProviderKey: null,
      gatewayProviderKey: null,
      role: 'implementer',
      harnessKey: 'codex-cli',
      harnessVersion: null,
      routeKey: null,
      rawProfile: null,
      modelKey: null,
      rawModelIdentifier: null,
      reasoningEffort: null,
      rawReasoningEffort: null,
      status: 'running',
      startedAt: 100n,
      finishedAt: null,
      exitCode: null,
      terminationReason: null,
      reportMarkdown: null,
      reportSummary: null,
      reportResult: null,
      accepted: false,
      acceptedAt: null,
      acceptedByUserId: null,
      acceptedByExecutionId: null,
      createdAt: 100n,
      updatedAt: 100n,
      ...overrides,
    }
  }

  it('loads a Run whose executions hold every stored status', async () => {
    await useRealSerializer()
    const stored = [...EXECUTION_STATUSES, 'cancelled']
    mocks.repository.listExecutionsByRun.mockResolvedValue(
      stored.map((status, index) =>
        storedExecution(`agex_${index}`, { status })
      )
    )

    const result = await getCompactRunContext('org_1', 'imprun_1')

    expect(result.data?.executions.map((row) => row.status)).toEqual([
      ...EXECUTION_STATUSES,
      'canceled',
    ])
  })

  it('loads a Run whose execution stored its changed paths', async () => {
    await useRealSerializer()
    mocks.repository.listExecutionsByRun.mockResolvedValue([
      storedExecution('agex_1', {
        runtimeConfiguration: { changedPaths: ['src/a.ts'] },
      }),
    ])

    const result = await getCompactRunContext('org_1', 'imprun_1')

    expect(result.data?.executions).toMatchObject([{ id: 'agex_1' }])
  })

  it('answers 500 when the built payload fails its own schema', async () => {
    mocks.delivery.resolveRun.mockResolvedValue({
      data: { ...run, status: 'not-a-status' },
      error: null,
    })
    const response = { status: vi.fn().mockReturnThis(), json: vi.fn() }

    const thrown = await getCompactRunContext('org_1', 'imprun_1').then(
      () => null,
      (error: unknown) => error
    )
    errorHandler(
      thrown,
      { path: '/compact' } as Request,
      response as unknown as Response,
      vi.fn()
    )

    expect(response.status).toHaveBeenCalledWith(500)
  })
})
