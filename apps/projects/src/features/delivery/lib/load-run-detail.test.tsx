import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { implementationRunSchema } from '@876/projects/contracts'

const mocks = vi.hoisted(() => ({
  wikiPages: vi.fn(),
  repositories: vi.fn(),
  repositoryLinks: vi.fn(),
  run: vi.fn(),
  steps: vi.fn(),
  briefs: vi.fn(),
  decisions: vi.fn(),
  executions: vi.fn(),
  checks: vi.fn(),
  reports: vi.fn(),
  activity: vi.fn(),
  issue: vi.fn(),
  project: vi.fn(),
  criteria: vi.fn(),
  development: vi.fn(),
}))
vi.mock('@/lib/clients/projects', () => ({
  projects: {
    delivery: {
      repositories: {
        list: mocks.repositories,
        listByProject: mocks.repositoryLinks,
      },
      runs: { retrieve: mocks.run, activity: mocks.activity },
      steps: { list: mocks.steps },
      briefs: { list: mocks.briefs },
      decisions: { list: mocks.decisions },
      executions: { list: mocks.executions },
      verificationChecks: { list: mocks.checks },
      reports: { listByRun: mocks.reports },
      acceptanceCriteria: { list: mocks.criteria },
    },
    wiki: { summaries: mocks.wikiPages },
    issues: { retrieve: mocks.issue },
    projects: { retrieve: mocks.project },
    developmentLinks: { list: mocks.development },
  },
}))
const { loadDeliveryRun } = await import('./load-run-detail')
const { RunDetailData } = await import('../components/run-detail-data')
const { RunDetailSections } = await import('../components/run-detail-panels')
const run = implementationRunSchema.parse({
  object: 'projects.implementation-run',
  id: 'run',
  tenantId: 'tenant',
  issueId: 'issue',
  projectId: 'project',
  number: 2,
  title: 'Inventory implementation',
  status: 'implementing',
  strategy: 'direct',
  baseBranch: 'main',
  workingBranch: 'feature/inventory',
  targets: ['apps/projects-api'],
  startedAt: 100,
  completedAt: null,
  createdByUserId: null,
  sourceRef: null,
  createdAt: 100,
  updatedAt: 200,
})
const empty = {
  data: {
    object: 'list',
    data: [],
    has_more: false,
    url: '/',
    total_count: null,
  },
  error: null,
}
const error = {
  code: 'projects/invalid-response',
  message: 'The Projects service returned an invalid response.',
}

beforeEach(() => {
  vi.clearAllMocks()
  for (const mock of Object.values(mocks)) mock.mockResolvedValue(empty)
  mocks.run.mockResolvedValue({ data: run, error: null })
  mocks.issue.mockResolvedValue({
    data: { identifier: 'PROJ-1', title: 'Inventory' },
    error: null,
  })
  mocks.project.mockResolvedValue({
    data: { slug: 'projects', name: 'Projects' },
    error: null,
  })
})

describe('standalone run detail', () => {
  it('starts all run reads before waiting and scopes dependent reads to run context', async () => {
    let resolveRun!: (value: { data: typeof run; error: null }) => void
    mocks.run.mockReturnValue(
      new Promise((resolve) => {
        resolveRun = resolve
      })
    )
    const pending = loadDeliveryRun('org', 'run', {
      reportCursor: 'report-cursor',
      activityCursor: 'event-cursor',
    })
    expect(mocks.steps).toHaveBeenCalledWith('org', 'run')
    expect(mocks.executions).toHaveBeenCalledWith('org', 'run')
    expect(mocks.reports).toHaveBeenCalledWith('org', 'run', {
      limit: 100,
      startingAfter: 'report-cursor',
    })
    expect(mocks.activity).toHaveBeenCalledWith('org', 'run', {
      limit: 50,
      startingAfter: 'event-cursor',
    })
    expect(mocks.issue).not.toHaveBeenCalled()
    resolveRun({ data: run, error: null })
    expect((await pending).error).toBeNull()
    expect(mocks.issue).toHaveBeenCalledWith('org', 'issue')
    expect(mocks.project).toHaveBeenCalledWith('org', 'project')
    expect(mocks.development).toHaveBeenCalledWith('org', 'issue')
  })
  it('preserves run errors and avoids dependent lookups', async () => {
    mocks.run.mockResolvedValue({ data: null, error })
    expect(await loadDeliveryRun('org', 'run')).toEqual({ data: null, error })
    expect(mocks.issue).not.toHaveBeenCalled()
  })
  it('preserves partial evidence failures as values without throwing or erasing primary data', async () => {
    mocks.checks.mockResolvedValue({ data: null, error })
    const result = await loadDeliveryRun('org', 'run')
    expect(result.data?.run.id).toBe('run')
    expect(result.data?.checks.error).toEqual(error)
    if (!result.data) throw new Error('Expected test run data')
    render(<RunDetailSections detail={result.data} query={{}} now={300} />)
    expect(
      screen.getByText('Run #2 · Inventory implementation')
    ).toBeInTheDocument()
    expect(
      screen.getByText('Some delivery evidence is unavailable')
    ).toBeInTheDocument()
    expect(screen.getByText('Unavailable')).toBeInTheDocument()
    expect(
      screen.getByRole('link', { name: 'PROJ-1 · Inventory' })
    ).toHaveAttribute('href', '/issues/PROJ-1')
  })
  it('exposes ten independent tabs and selects a requested paginated section', async () => {
    mocks.reports.mockResolvedValue({
      data: {
        ...empty.data,
        has_more: true,
        data: [
          {
            id: 'report-1',
            title: 'Report title',
            kind: 'implementation',
            status: 'final',
            outcome: 'completed',
            sequence: 1,
            summary: 'Summary',
          },
        ],
      },
      error: null,
    })
    const result = await loadDeliveryRun('org', 'run')
    if (!result.data) throw new Error('Expected test run data')
    render(
      <RunDetailSections
        detail={result.data}
        query={{ section: 'reports', activityCursor: 'event-9' }}
        now={300}
      />
    )
    expect(screen.getAllByRole('tab')).toHaveLength(10)
    expect(screen.getByRole('tab', { name: 'Reports' })).toHaveAttribute(
      'aria-selected',
      'true'
    )
    expect(screen.getByRole('link', { name: 'Report title' })).toHaveAttribute(
      'href',
      '/reports/delivery/report-1'
    )
    expect(
      screen.getByRole('link', { name: 'Older reports' }).getAttribute('href')
    ).toContain('reportCursor=report-1')
    expect(
      screen.getByRole('link', { name: 'Older reports' }).getAttribute('href')
    ).toContain('activityCursor=event-9')
  })
  it('renders a run failure locally rather than throwing a framework error', async () => {
    mocks.run.mockResolvedValue({ data: null, error })
    render(
      await RunDetailData({
        orgId: 'org',
        params: Promise.resolve({ runId: 'run' }),
        searchParams: Promise.resolve({}),
      })
    )
    expect(
      screen.getByText('Delivery run could not be loaded')
    ).toBeInTheDocument()
  })
  it('retains safe development evidence and rejects unsafe links', async () => {
    mocks.development.mockResolvedValue({
      data: {
        ...empty.data,
        data: [
          {
            id: 'safe',
            implementationRunId: 'run',
            agentExecutionId: null,
            kind: 'branch',
            label: 'Branch',
            url: 'https://github.com/876-workspace/876/tree/feature/inventory',
            state: 'open',
          },
          {
            id: 'unsafe',
            implementationRunId: 'run',
            agentExecutionId: null,
            kind: 'commit',
            label: 'Unsafe commit',
            url: 'javascript:alert(1)',
            state: null,
          },
          {
            id: 'other',
            implementationRunId: 'other-run',
            agentExecutionId: null,
            kind: 'branch',
            label: 'Unrelated',
            url: 'https://example.com',
            state: null,
          },
        ],
      },
      error: null,
    })
    const result = await loadDeliveryRun('org', 'run')
    if (!result.data) throw new Error('Expected test run data')
    render(
      <RunDetailSections
        detail={result.data}
        query={{ section: 'development' }}
        now={300}
      />
    )
    expect(screen.getByRole('link', { name: 'Branch' })).toHaveAttribute(
      'rel',
      'noopener noreferrer'
    )
    expect(
      screen.getByText('Unsafe commit · Link unavailable')
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('link', { name: 'Unsafe commit' })
    ).not.toBeInTheDocument()
    expect(screen.queryByText('Unrelated')).not.toBeInTheDocument()
  })
  it('renders bounded activity metadata and links a subject to its selected section', async () => {
    mocks.activity.mockResolvedValue({
      data: {
        ...empty.data,
        data: [
          {
            id: 'event',
            subjectType: 'step',
            subjectId: 'step',
            runId: 'run',
            eventType: 'step.status-changed',
            actorType: 'system',
            actorExecutionId: null,
            occurredAt: 200,
            metadata: {
              fromStatus: 'running',
              toStatus: 'completed',
              logs: 'SECRET RAW LOG',
            },
          },
        ],
      },
      error: null,
    })
    const result = await loadDeliveryRun('org', 'run')
    if (!result.data) throw new Error('Expected test run data')
    render(
      <RunDetailSections
        detail={result.data}
        query={{ section: 'activity' }}
        now={300}
      />
    )
    expect(
      screen.getByRole('link', { name: 'step status changed' })
    ).toHaveAttribute('href', '/delivery/runs/run?section=steps#steps')
    expect(screen.getByText('System · running → completed')).toBeInTheDocument()
    expect(screen.queryByText('SECRET RAW LOG')).not.toBeInTheDocument()
  })
  it('returns the streamed run shell while secondary activity is still pending', async () => {
    let resolveActivity!: (value: typeof empty) => void
    mocks.activity.mockReturnValue(
      new Promise((resolve) => {
        resolveActivity = resolve
      })
    )
    const content = await RunDetailData({
      orgId: 'org',
      params: Promise.resolve({ runId: 'run' }),
      searchParams: Promise.resolve({}),
    })
    expect(content).toBeTruthy()
    expect(mocks.activity).toHaveBeenCalled()
    resolveActivity(empty)
  })
})
