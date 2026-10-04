/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { render, screen } from '@testing-library/react'
import type {
  AgentExecution,
  ImplementationRun,
  ImplementationStep,
  VerificationCheck,
} from '@876/projects/contracts'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  listBriefs: vi.fn(),
  listReports: vi.fn(),
  listDecisions: vi.fn(),
  listDevelopment: vi.fn(),
  listWiki: vi.fn(),
  listRepositories: vi.fn(),
  listRepositoryLinks: vi.fn(),
  listRuns: vi.fn(),
  listSteps: vi.fn(),
  listExecutions: vi.fn(),
  listChecks: vi.fn(),
}))

vi.mock('@/lib/clients/projects', () => ({
  projects: {
    wiki: { summaries: mocks.listWiki },
    developmentLinks: { list: mocks.listDevelopment },
    delivery: {
      briefs: { list: mocks.listBriefs },
      reports: { listByRun: mocks.listReports },
      decisions: { list: mocks.listDecisions },
      repositories: {
        list: mocks.listRepositories,
        listByProject: mocks.listRepositoryLinks,
      },
      runs: { list: mocks.listRuns },
      steps: { list: mocks.listSteps },
      executions: { list: mocks.listExecutions },
      verificationChecks: { list: mocks.listChecks },
    },
  },
}))

import { IssueImplementationData } from './issue-implementation-data'

function list<T>(data: T[]) {
  return {
    data: {
      object: 'list',
      data,
      hasMore: false,
      totalCount: data.length,
      url: '/',
    },
    error: null,
  }
}

function makeRun(
  overrides: Partial<ImplementationRun> = {}
): ImplementationRun {
  return {
    object: 'projects.implementation-run',
    id: 'imprun_1',
    tenantId: 'prjten_1',
    issueId: 'iss_1',
    projectId: 'prj_1',
    number: 1,
    title: 'Ship the Delivery backend',
    status: 'verifying',
    strategy: 'delegated',
    baseBranch: 'main',
    workingBranch: 'feature/projects-delivery',
    targets: [],
    startedAt: 1790000000,
    completedAt: null,
    createdByUserId: null,
    sourceRef: null,
    createdAt: 1790000000,
    updatedAt: 1790000000,
    ...overrides,
  }
}

function makeStep(
  overrides: Partial<ImplementationStep> = {}
): ImplementationStep {
  return {
    object: 'projects.implementation-step',
    id: 'impstp_1',
    tenantId: 'prjten_1',
    runId: 'imprun_1',
    key: 'api',
    title: 'Schema and API',
    descriptionMarkdown: '',
    status: 'completed',
    position: 0,
    createdAt: 1790000000,
    updatedAt: 1790000000,
    ...overrides,
  }
}

function makeExecution(
  overrides: Partial<AgentExecution> = {}
): AgentExecution {
  return {
    object: 'projects.agent-execution',
    id: 'agex_1',
    tenantId: 'prjten_1',
    runId: 'imprun_1',
    stepId: null,
    briefId: null,
    parentExecutionId: null,
    sourceRef: null,
    modelProviderKey: null,
    gatewayProviderKey: null,
    role: 'implementer',
    harnessKey: 'codex-cli',
    harnessVersion: null,
    routeKey: 'muse',
    rawProfile: 'muse',
    modelKey: 'muse-spark-1.3-contributor',
    rawModelIdentifier: 'muse-spark-1.3-contributor',
    reasoningEffort: 'xhigh',
    rawReasoningEffort: 'xhigh',
    status: 'completed',
    startedAt: 1790000000,
    finishedAt: 1790000600,
    exitCode: 0,
    terminationReason: null,
    reportMarkdown: null,
    reportSummary: null,
    reportOutcome: 'completed',
    accepted: true,
    acceptedAt: null,
    acceptedByUserId: null,
    acceptedByExecutionId: null,
    createdAt: 1790000000,
    updatedAt: 1790000000,
    ...overrides,
  }
}

function makeCheck(
  overrides: Partial<VerificationCheck> = {}
): VerificationCheck {
  return {
    object: 'projects.verification-check',
    id: 'verchk_1',
    tenantId: 'prjten_1',
    runId: 'imprun_1',
    stepId: null,
    briefId: null,
    executionId: null,
    name: 'API tests',
    kind: 'unit-test',
    level: 'orchestrator',
    command: 'pnpm --filter @876/projects-api test',
    status: 'passed',
    summary: '',
    testCount: 1936,
    failureCount: 0,
    durationMs: null,
    externalUrl: null,
    verifiedAt: 1790000000,
    createdAt: 1790000000,
    updatedAt: 1790000000,
    ...overrides,
  }
}

async function renderSection() {
  const element = await IssueImplementationData({
    orgId: 'org_1',
    issueRef: 'PROJ-234',
  })
  return render(<>{element}</>)
}

describe('IssueImplementationData', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    for (const mock of Object.values(mocks)) mock.mockResolvedValue(list([]))
    mocks.listSteps.mockResolvedValue(list([makeStep()]))
    mocks.listExecutions.mockResolvedValue(list([makeExecution()]))
    mocks.listChecks.mockResolvedValue(list([makeCheck()]))
  })

  it('renders nothing when Delivery is disabled for the organization', async () => {
    mocks.listRuns.mockResolvedValue({
      data: null,
      error: {
        code: 'projects/delivery-disabled',
        message: 'Delivery is disabled.',
      },
    })

    const { container } = await renderSection()

    expect(container).toBeEmptyDOMElement()
    expect(mocks.listSteps).not.toHaveBeenCalled()
  })

  it('shows an empty state when the issue has no runs', async () => {
    mocks.listRuns.mockResolvedValue(list([]))

    await renderSection()

    expect(screen.getByText('No implementation runs yet.')).toBeInTheDocument()
    expect(mocks.listSteps).not.toHaveBeenCalled()
  })

  it('summarises the latest run with steps, agent provenance, and checks', async () => {
    mocks.listRuns.mockResolvedValue(
      list([
        makeRun({ id: 'imprun_0', number: 1, status: 'canceled' }),
        makeRun({ number: 2 }),
      ])
    )

    await renderSection()

    expect(screen.getByRole('heading', { name: /Run #2/ })).toBeInTheDocument()
    expect(screen.getByText('verifying')).toBeInTheDocument()
    expect(screen.getByText('Run history / choose run')).toBeInTheDocument()
    expect(screen.getByText(/1 \/ 1 steps/)).toBeInTheDocument()
    expect(screen.getByText('Codex CLI')).toBeInTheDocument()
    expect(screen.getByText('via Muse')).toBeInTheDocument()
    expect(screen.getByText('1936 tests')).toBeInTheDocument()
    expect(mocks.listSteps).toHaveBeenCalledWith('org_1', 'imprun_1')
  })

  it('keeps the run visible when its details fail to load', async () => {
    mocks.listRuns.mockResolvedValue(list([makeRun()]))
    mocks.listChecks.mockResolvedValue({
      data: null,
      error: { code: 'projects/internal-error', message: 'Unavailable.' },
    })

    await renderSection()

    expect(screen.getByRole('heading', { name: /Run #1/ })).toBeInTheDocument()
    expect(
      screen.getByText('Some Delivery evidence is unavailable')
    ).toBeInTheDocument()
  })
})
