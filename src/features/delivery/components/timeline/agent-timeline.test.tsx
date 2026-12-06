/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  briefSchema,
  decisionSchema,
  executionSchema,
  executionTimelineSchema,
  runSchema,
  runStepSchema,
  runTaskSchema,
  taskRollupSchema,
  usageSummarySchema,
} from '@876/projects/contracts'

const mocks = vi.hoisted(() => ({
  refresh: vi.fn(),
  reviewDecision: vi.fn(),
  runtimeTimeline: vi.fn(),
}))

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
}))

vi.mock('@/lib/client/delivery', () => ({
  deliveryClient: {
    reviewDecision: mocks.reviewDecision,
    runtimeTimeline: mocks.runtimeTimeline,
  },
}))

const { buildAgentTimelineData, buildUsageBreakdown, buildUsageSummaryQueryForRun } =
  await import('./timeline-model.js')
const { RunTimelineWorkspace } = await import('./run-timeline-workspace.js')
const { RunFinalization } = await import('../run-finalization.js')

const baseRun = runSchema.parse({
  object: 'projects.run',
  id: 'run_1',
  tenantId: 'tenant_1',
  issueId: 'issue_1',
  projectId: 'project_1',
  number: 1,
  title: 'Investigate checkout latency spike',
  status: 'completed',
  result: 'completed',
  strategy: 'direct',
  baseBranch: 'main',
  workingBranch: 'feat/latency-fix',
  targets: ['src/checkout'],
  startedAt: 1000,
  completedAt: 1030,
  createdByUserId: null,
  sourceRef: null,
  createdAt: 1000,
  updatedAt: 1030,
})

const orchestratorExec = executionSchema.parse({
  object: 'projects.execution',
  id: 'exec_orch',
  tenantId: 'tenant_1',
  runId: 'run_1',
  stepId: null,
  briefId: null,
  parentExecutionId: null,
  sourceRef: null,
  role: 'orchestrator',
  harnessKey: 'claude-code',
  harnessName: 'Claude Code',
  harnessVersion: null,
  routeKey: null,
  modelProviderKey: 'anthropic',
  gatewayProviderKey: null,
  rawProfile: null,
  modelKey: 'claude-opus-4-6',
  modelName: 'Claude Opus 4.6',
  rawModelIdentifier: 'claude-opus-4-6',
  reasoningEffort: 'medium',
  rawReasoningEffort: null,
  status: 'completed',
  startedAt: 1000,
  finishedAt: 1030,
  exitCode: 0,
  terminationReason: null,
  reportMarkdown: null,
  reportSummary: 'Coordinated subagents and verified latency fix.',
  reportResult: 'completed',
  accepted: true,
  acceptedAt: 1030,
  acceptedByUserId: null,
  acceptedByExecutionId: null,
  createdAt: 1000,
  updatedAt: 1030,
})

const childEarlyExec = executionSchema.parse({
  ...orchestratorExec,
  id: 'exec_early',
  parentExecutionId: 'exec_orch',
  role: 'researcher',
  briefId: 'brief_early',
  harnessKey: 'codex',
  harnessName: 'Codex',
  modelKey: 'gpt-6-2-sol',
  modelName: 'GPT-6.2 Sol',
  rawModelIdentifier: 'gpt-6.2-sol',
  startedAt: 1005,
  finishedAt: 1018,
  createdAt: 1005,
  updatedAt: 1018,
})

const childLateExec = executionSchema.parse({
  ...orchestratorExec,
  id: 'exec_late',
  parentExecutionId: 'exec_orch',
  role: 'implementer',
  briefId: 'brief_late',
  harnessKey: 'agy',
  harnessName: 'Antigravity',
  modelKey: 'gemini-4-neon',
  modelName: 'Gemini 4 Neon',
  rawModelIdentifier: 'gemini-4-neon',
  status: 'failed',
  startedAt: 1012,
  finishedAt: 1024,
  terminationReason: 'Query timed out after 10s',
  createdAt: 1010,
  updatedAt: 1024,
})

const briefEarly = briefSchema.parse({
  object: 'projects.brief',
  id: 'brief_early',
  tenantId: 'tenant_1',
  runId: 'run_1',
  stepId: null,
  key: 'log-analyst',
  kind: 'research',
  title: 'Log analyst',
  objective: 'Inspect Sentry latency traces',
  bodyMarkdown: 'Inspect traces for p95 spikes.',
  status: 'completed',
  scopePaths: [],
  forbiddenPaths: [],
  recommendedCapability: null,
  position: 0,
  createdAt: 1004,
  updatedAt: 1018,
})

const briefLate = briefSchema.parse({
  ...briefEarly,
  id: 'brief_late',
  key: 'metrics-query',
  kind: 'implementation',
  title: 'Metrics query',
  position: 1,
})

const taskEarly = runTaskSchema.parse({
  object: 'projects.run-task',
  id: 'task_1',
  tenantId: 'tenant_1',
  projectId: 'project_1',
  issueId: 'issue_1',
  planId: null,
  goalKey: null,
  parentTaskId: null,
  key: 'search-sentry',
  title: 'Search Sentry errors',
  description: 'Check checkout service p95 latency.',
  status: 'completed',
  position: 0,
  priority: 'medium',
  origin: 'projects',
  revision: 1,
  sourceRef: null,
  createdByUserId: null,
  createdByExecutionId: null,
  assignedExecutionId: 'exec_early',
  blockingReason: null,
  startedAt: 1006,
  completedAt: 1016,
  canceledAt: null,
  runAttempt: {
    object: 'projects.run-task-attempt',
    id: 'att_1',
    tenantId: 'tenant_1',
    taskId: 'task_1',
    runId: 'run_1',
    executionId: 'exec_early',
    status: 'completed',
    attemptNumber: 1,
    sourceRef: null,
    startedAt: 1006,
    completedAt: 1016,
    failureReason: null,
    createdAt: 1006,
    updatedAt: 1016,
  },
  createdAt: 1006,
  updatedAt: 1016,
})

const rollupEarly = taskRollupSchema.parse({
  object: 'projects.task-rollup',
  id: 'rollup_1',
  runId: 'run_1',
  taskId: 'task_1',
  executionId: 'exec_early',
  computedAt: 1016,
  windowStart: 1006,
  windowEnd: 1016,
  elapsedMs: 10000,
  modelMs: 4000,
  toolMs: 6000,
  humanWaitMs: 0,
  quietMs: 0,
  toolCount: 3,
  failedTools: 0,
  editCount: 1,
  filesTouched: 2,
  tokensIn: 1200,
  tokensOut: 400,
  costUsd: 0.012,
  derived: true,
})

const stepUnassigned = runStepSchema.parse({
  object: 'projects.run-step',
  id: 'step_1',
  tenantId: 'tenant_1',
  runId: 'run_1',
  key: 'plan',
  title: 'Inspect deployment diff',
  descriptionMarkdown: 'Compare pool size before and after deploy 4177.',
  status: 'completed',
  kind: 'group',
  objectiveMarkdown: null,
  completionCriteria: ['Confirm pool size regression'],
  sourceRef: null,
  position: 0,
  startedAt: 1000,
  finishedAt: 1004,
  createdAt: 1000,
  updatedAt: 1004,
})

const openDecision = decisionSchema.parse({
  object: 'projects.decision',
  id: 'dec_1',
  tenantId: 'tenant_1',
  runId: 'run_1',
  stepId: null,
  title: 'Restore connection pool size to 40',
  kind: 'decision',
  createdByUserId: null,
  createdByExecutionId: 'exec_orch',
  bodyMarkdown: 'Pool size dropped from 40 to 10 in deploy 4177.',
  status: 'proposed',
  supersededById: null,
  projectId: 'project_1',
  number: 1,
  displayId: 'D01',
  planKey: null,
  category: null,
  alternatives: [],
  consequencesMarkdown: '',
  decidedAt: null,
  decidedByUserId: null,
  decidedByExecutionId: null,
  provenance: 'native',
  sourceRef: null,
  currentRevision: 1,
  createdAt: 1025,
  updatedAt: 1025,
})

const usageSummary = usageSummarySchema.parse({
  since: '2026-12-01',
  until: '2026-12-01',
  groupBy: 'model',
  groups: [
    {
      key: 'claude-opus-4-6',
      inputTokens: 49000,
      cachedInputTokens: 22100,
      cacheWriteTokens: 0,
      outputTokens: 9200,
      reasoningTokens: 0,
      cost: 0.16,
      costBasis: 'api-equivalent',
      currency: 'USD',
      unpricedObservations: 0,
      cacheHitRate: 22100 / 49000,
      cacheSavings: 0.04,
    },
  ],
  limits: [],
})

beforeEach(() => {
  vi.clearAllMocks()
  mocks.reviewDecision.mockResolvedValue({ data: { ...openDecision, status: 'accepted' }, error: null })
})

describe('timeline-model', () => {
  it('orders orchestrator first, then children by start time', () => {
    const data = buildAgentTimelineData({
      run: baseRun,
      executions: [childLateExec, childEarlyExec, orchestratorExec],
      steps: [stepUnassigned],
      tasks: [taskEarly],
      briefs: [briefEarly, briefLate],
      decisions: [openDecision],
      taskRollups: [rollupEarly],
      usageSummary,
      now: 1030,
    })

    expect(data.lanes.map((lane) => lane.id)).toEqual([
      'exec_orch',
      'exec_early',
      'exec_late',
    ])
    expect(data.lanes[0]!.name).toBe('Orchestrator')
    expect(data.lanes[1]!.name).toBe('Log analyst')
    expect(data.lanes[2]!.name).toBe('Metrics query')
    // Orchestrator lane projects unassigned timed step and hatched worker wait gap.
    const orchStepBar = data.lanes[0]!.bars.find((b) => b.sourceType === 'step')
    expect(orchStepBar?.title).toBe('Inspect deployment diff')
    expect(orchStepBar?.hatched).toBe(false)
    expect(orchStepBar?.stepRowId).toBe('step:step_1')

    const orchWaitBar = data.lanes[0]!.bars.find((b) => b.sourceType === 'wait')
    expect(orchWaitBar?.title).toBe('Waiting on workers')
    expect(orchWaitBar?.hatched).toBe(true)

    // Solid completed work bar is NOT hatched; queued wait bar IS hatched.
    const earlyWorkBar = data.lanes[1]!.bars.find((b) => b.sourceType === 'task')
    expect(earlyWorkBar?.hatched).toBe(false)
    expect(earlyWorkBar?.totalTokens).toBe(1600)
    expect(earlyWorkBar?.costUsd).toBe(0.012)

    const lateQueueBar = data.lanes[2]!.bars.find((b) => b.sourceType === 'wait')
    expect(lateQueueBar?.hatched).toBe(true)
    expect(lateQueueBar?.kind).toBe('waiting')

    expect(data.isLive).toBe(false)
    expect(data.nowPercent).toBeNull()
    expect(data.srTableRows.length).toBeGreaterThanOrEqual(4)
  })

  it('keeps completed tasks solid even when task rollups report minor humanWaitMs', () => {
    const data = buildAgentTimelineData({
      run: baseRun,
      executions: [orchestratorExec, childEarlyExec],
      steps: [],
      tasks: [taskEarly],
      briefs: [briefEarly],
      taskRollups: [{ ...rollupEarly, humanWaitMs: 500 }],
      now: 1030,
    })
    const workBar = data.lanes[1]!.bars.find((b) => b.sourceType === 'task')
    expect(workBar?.hatched).toBe(false)
  })

  it('computes a live now marker on active runs', () => {
    const liveRun = { ...baseRun, status: 'implementing' as const, completedAt: null }
    const liveExec = { ...orchestratorExec, status: 'running' as const, finishedAt: null }
    const data = buildAgentTimelineData({
      run: liveRun,
      executions: [liveExec],
      steps: [],
      tasks: [],
      now: 1045,
    })

    expect(data.isLive).toBe(true)
    expect(data.nowPercent).toBe(100)
    expect(data.lanes[0]!.bars[0]!.hatched).toBe(true)
    expect(data.lanes[0]!.bars[0]!.estimated).toBe(true)
  })

  it('clamps usageSummary query date windows to 365 days', () => {
    const query = buildUsageSummaryQueryForRun(
      {
        id: 'run_old',
        startedAt: Date.parse('2024-01-01T00:00:00Z') / 1000,
        completedAt: null,
        createdAt: Date.parse('2024-01-01T00:00:00Z') / 1000,
      },
      Date.parse('2026-12-01T00:00:00Z') / 1000
    )
    expect(query.since).toBe('2024-01-01')
    expect(query.until).toBe('2024-12-31')
    expect(query.runId).toBe('run_old')
  })

  it('builds honest empty usage when neither runtime nor usage summary has data', () => {
    const usage = buildUsageBreakdown({
      selectedLane: null,
      runtimeTimeline: null,
      taskRollups: [],
      usageSummary: null,
    })
    expect(usage.hasUsage).toBe(false)
    expect(usage.totalTokens).toBe(0)
    expect(usage.costUsd).toBeNull()
  })

  it('prefers execution runtime modelCalls over run-level usage summary', () => {
    const runtimeTimeline = executionTimelineSchema.parse({
      executionId: 'exec_early',
      runId: 'run_1',
      turns: [],
      entries: [
        {
          entry: 'item',
          item: {
            object: 'projects.execution-item',
            id: 'item_1',
            executionId: 'exec_early',
            turnId: null,
            kind: 'model_call',
            title: 'Analyze logs',
            status: 'completed',
            startedAt: 1006,
            endedAt: 1009,
            durationMs: 3000,
            safeAttributes: {},
            contentRef: null,
            provenance: 'native',
            modelCall: {
              object: 'projects.model-call',
              itemId: 'item_1',
              model: 'gpt-6.2-sol',
              tokensIn: 2400,
              tokensOut: 600,
              tokensCached: 1000,
              latencyMs: 420,
              costUsd: 0.008,
              statusCode: '200',
            },
          },
        },
      ],
      nextCursor: null,
      hasMore: false,
    })

    const data = buildAgentTimelineData({
      run: baseRun,
      executions: [orchestratorExec, childEarlyExec],
      steps: [],
      tasks: [],
      briefs: [briefEarly],
      runtimeTimelinesByExecution: { exec_early: runtimeTimeline },
      usageSummary,
      now: 1030,
    })
    const usage = buildUsageBreakdown({
      selectedLane: data.lanes[1]!,
      runtimeTimeline,
      usageSummary,
    })
    expect(usage.scope).toBe('execution')
    expect(usage.plainInputTokens).toBe(1400)
    expect(usage.cachedInputTokens).toBe(1000)
    expect(usage.outputTokens).toBe(600)
    expect(usage.costUsd).toBe(0.008)
    expect(usage.latencyMs).toBe(420)
  })
})

describe('RunTimelineWorkspace', () => {
  it('renders timeline, sr-only table, hover/focus card, lane selection, expandable steps, inline decision actions, and usage card without context window', async () => {
    render(
      <RunTimelineWorkspace
        run={baseRun}
        executions={[childLateExec, childEarlyExec, orchestratorExec]}
        steps={[stepUnassigned]}
        tasks={[taskEarly]}
        briefs={[briefEarly, briefLate]}
        decisions={[openDecision]}
        taskRollups={[rollupEarly]}
        usageSummary={usageSummary}
        now={1030}
        canDecide
      />
    )

    // Screen-reader table equivalent is rendered
    const srTable = screen.getByRole('table', { name: 'Agent timeline' })
    expect(srTable).toBeInTheDocument()
    expect(within(srTable).getByText('Search Sentry errors')).toBeInTheDocument()

    // Context-window card is intentionally omitted (Req 4 / D03)
    expect(screen.queryByText(/context window/i)).not.toBeInTheDocument()

    // Focus on a timeline bar opens the hover/focus card with name, status, duration, tokens & cost
    const barButton = screen.getByRole('button', {
      name: /Log analyst: Search Sentry errors/i,
    })
    fireEvent.focus(barButton)
    const hoverCard = screen.getByRole('region', {
      name: 'Details for Search Sentry errors',
    })
    expect(hoverCard).toBeInTheDocument()
    expect(within(hoverCard).getByText('10s')).toBeInTheDocument()
    expect(within(hoverCard).getByText('1,600 tokens')).toBeInTheDocument()
    expect(within(hoverCard).getByText('$0.01')).toBeInTheDocument()

    // Escape closes the hover/focus card
    fireEvent.keyDown(barButton, { key: 'Escape' })
    expect(
      screen.queryByRole('region', { name: 'Details for Search Sentry errors' })
    ).not.toBeInTheDocument()

    // Clicking the bar selects its lane and expands the matching step output
    fireEvent.click(barButton)
    expect(
      screen.getByText('Check checkout service p95 latency.')
    ).toBeVisible()

    // Usage card updates to execution-scoped rollup usage for the selected lane
    expect(screen.getByText('Execution usage (task rollups)')).toBeInTheDocument()
    expect(screen.getAllByText('1,200').length).toBeGreaterThanOrEqual(2)
    expect(
      screen.getByRole('img', {
        name: /Token breakdown: Input 1,200, Output 400/i,
      })
    ).toBeInTheDocument()

    // Inline decision Accept button triggers deliveryClient.reviewDecision
    const acceptButton = screen.getByRole('button', { name: 'Accept' })
    fireEvent.click(acceptButton)
    expect(mocks.reviewDecision).toHaveBeenCalledWith('dec_1', {
      status: 'accepted',
    })
    expect(await screen.findByText('accepted')).toBeInTheDocument()
  })

  it('shows the live "Now" marker on active runs', () => {
    const liveRun = { ...baseRun, status: 'implementing' as const, completedAt: null }
    const liveExec = { ...orchestratorExec, status: 'running' as const, finishedAt: null }
    render(
      <RunTimelineWorkspace
        run={liveRun}
        executions={[liveExec]}
        steps={[]}
        tasks={[]}
        now={1045}
      />
    )
    expect(screen.getByText(/Now · 45s/)).toBeInTheDocument()
    expect(screen.getByText('No token usage recorded yet.')).toBeInTheDocument()
  })

  it('supports keyboard navigation across lanes, focus inside hover card, phone lane bars, and lazy runtime trace loading', async () => {
    const runtimeTimeline = executionTimelineSchema.parse({
      executionId: 'exec_orch',
      runId: 'run_1',
      turns: [],
      entries: [
        {
          entry: 'item',
          item: {
            object: 'projects.execution-item',
            id: 'item_orch_1',
            executionId: 'exec_orch',
            turnId: null,
            kind: 'tool_call',
            title: 'Inspect connection pool',
            status: 'completed',
            startedAt: 1001,
            endedAt: 1003,
            durationMs: 2000,
            safeAttributes: { command: 'git diff HEAD~1' },
            contentRef: null,
            provenance: 'native',
            modelCall: {
              object: 'projects.model-call',
              itemId: 'item_orch_1',
              model: 'claude-opus-4-6',
              tokensIn: 1500,
              tokensOut: 300,
              tokensCached: 500,
              latencyMs: 310,
              costUsd: 0.005,
              statusCode: '200',
            },
          },
        },
      ],
      nextCursor: null,
      hasMore: false,
    })
    mocks.runtimeTimeline.mockResolvedValue({ data: runtimeTimeline, error: null })

    const { container } = render(
      <RunTimelineWorkspace
        run={baseRun}
        executions={[orchestratorExec, childEarlyExec]}
        steps={[stepUnassigned]}
        tasks={[taskEarly]}
        briefs={[briefEarly]}
        taskRollups={[rollupEarly]}
        usageSummary={usageSummary}
        now={1030}
      />
    )

    // ArrowDown moves focus from orchestrator's first bar to child lane's first bar
    const orchBar = screen.getByRole('button', {
      name: /Orchestrator: Inspect deployment diff/i,
    })
    const childBar = screen.getByRole('button', {
      name: /Log analyst: Search Sentry errors/i,
    })
    fireEvent.focus(orchBar)
    expect(
      screen.getByRole('region', { name: 'Details for Inspect deployment diff' })
    ).toBeInTheDocument()

    // Moving focus into the hover card link keeps the card open, Escape dismisses & restores focus
    const hoverCard = screen.getByRole('region', {
      name: 'Details for Inspect deployment diff',
    })
    const execLink = within(hoverCard).getByRole('link', { name: 'Execution' })
    fireEvent.blur(orchBar)
    fireEvent.focus(execLink)
    expect(hoverCard).toBeInTheDocument()
    fireEvent.keyDown(hoverCard, { key: 'Escape' })
    expect(
      screen.queryByRole('region', { name: 'Details for Inspect deployment diff' })
    ).not.toBeInTheDocument()
    expect(document.activeElement).toBe(orchBar)

    fireEvent.keyDown(orchBar, { key: 'ArrowDown' })
    expect(document.activeElement).toBe(childBar)
    fireEvent.keyDown(childBar, { key: 'ArrowUp' })
    expect(document.activeElement).toBe(orchBar)

    // Phone vertical lane list exposes lane bars and updates selection
    const phoneTimeline = container.querySelector(
      '[data-slot="agent-timeline-phone"]'
    ) as HTMLElement
    expect(phoneTimeline).toBeTruthy()
    const orchLane = container.querySelector(
      '[data-lane-id="exec_orch"]'
    ) as HTMLElement
    expect(orchLane).toBeTruthy()
    expect(orchLane).not.toHaveTextContent('Claude Code ·')
    expect(
      within(orchLane).getByRole('img', { name: 'Claude Code' })
    ).toHaveAttribute('title', 'Claude Code')
    const phoneOrchBar = within(phoneTimeline).getByRole('button', {
      name: /Inspect deployment diff/i,
    })
    fireEvent.click(phoneOrchBar)
    expect(phoneOrchBar).toHaveAttribute('aria-pressed', 'true')

    // Loading runtime trace updates the selected lane's bars and usage card
    const loadTraceBtn = screen.getByRole('button', {
      name: 'Load runtime trace',
    })
    fireEvent.click(loadTraceBtn)
    expect(mocks.runtimeTimeline).toHaveBeenCalledWith('exec_orch')
    expect(await screen.findByText('Execution usage')).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: /Orchestrator: Inspect connection pool/i })
    ).toBeInTheDocument()
  })

  it('opens RunFinalization dialog with Console NativeSelect outcome options', () => {
    render(
      <RunFinalization
        runId="run_1"
        tasks={[{ id: 'task_1', title: 'Verify checkout pool' }]}
      />
    )
    fireEvent.click(screen.getByRole('button', { name: 'Resolve' }))
    expect(screen.getByText('Resolve this run')).toBeInTheDocument()
    const outcome = screen.getByRole('combobox', { name: 'Outcome' })
    expect(outcome).toHaveValue('completed')
    expect(screen.getByText('Verify checkout pool')).toBeInTheDocument()
  })
})
