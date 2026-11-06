/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ProjectRunsView } from './project-runs-view.js'
import type { ProjectRunItem } from '@876/projects'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}))

const MOCK_RUN: ProjectRunItem = {
  id: 'run_1',
  number: 42,
  title: 'Implement OAuth callback',
  summary: 'Added auth handler and tests',
  status: 'implementing',
  createdAt: 1700000000,
  updatedAt: 1700000000,
  issue: {
    id: 'iss_1',
    identifier: 'AUTH-101',
    title: 'OAuth integration',
    teamId: 'tm_1',
    teamName: 'Core Eng',
    teamKey: 'ENG',
  },
  latestExecution: {
    id: 'exec_1',
    agentKey: 'agent-builder',
    actorKind: 'ai',
    harnessKey: 'primary',
    status: 'running',
    startedAt: 1700000000,
    endedAt: null,
    exitReason: null,
  },
  executions: [],
  pullRequests: [
    {
      id: 'pr_1',
      number: 88,
      title: 'feat: add oauth',
      url: 'https://github.com/org/repo/pull/88',
      state: 'open',
      draft: false,
      checksState: 'PASSING',
      reviewState: 'APPROVED',
    },
  ],
  failedVerificationsCount: 0,
  verificationsCount: 0,
}

describe('ProjectRunsView', () => {
  afterEach(cleanup)

  it('renders active runs, session link, and PR link', () => {
    render(
      <ProjectRunsView
        projectId="prj_1"
        data={{
          object: 'projects.project-runs',
          truncated: false,
          active: [MOCK_RUN],
          needsAttention: [],
          completed: [],
          availableTeams: [{ id: 'tm_1', key: 'ENG', name: 'Core Eng' }],
          availableAgents: ['agent-builder'],
          availableIssues: [
            { id: 'iss_1', identifier: 'AUTH-101', title: 'OAuth integration' },
          ],
        }}
        currentFilters={{}}
      />
    )

    expect(
      screen.getByText(/AUTH-101 · Implement OAuth callback · attempt 42/)
    ).toBeInTheDocument()
    expect(screen.getAllByText('AUTH-101')[0]).toBeInTheDocument()
    expect(screen.getByText('Session')).toBeInTheDocument()
    expect(screen.getAllByText('#88')[0]).toBeInTheDocument()
    expect(
      screen.getByText(/Starting a Run stays on the Issue or Plan/)
    ).toBeInTheDocument()
  })

  it('renders needs attention runs when blocked or failed', () => {
    const failedRun: ProjectRunItem = {
      ...MOCK_RUN,
      id: 'run_2',
      number: 43,
      status: 'blocked',
    }

    render(
      <ProjectRunsView
        projectId="prj_1"
        data={{
          object: 'projects.project-runs',
          truncated: false,
          active: [],
          needsAttention: [failedRun],
          completed: [],
          availableTeams: [],
          availableAgents: [],
          availableIssues: [],
        }}
        currentFilters={{}}
      />
    )

    expect(screen.getByText(/Needs Attention/)).toBeInTheDocument()
    expect(screen.getByText(/AUTH-101 · Implement OAuth callback · attempt 43/)).toBeInTheDocument()
  })

  it('shows a notice when more Runs exist than are listed', () => {
    render(
      <ProjectRunsView
        projectId="prj_1"
        data={{
          object: 'projects.project-runs',
          truncated: true,
          active: [],
          needsAttention: [],
          completed: [],
          availableTeams: [],
          availableAgents: [],
          availableIssues: [],
        }}
        currentFilters={{}}
      />
    )
    expect(screen.getByRole('status')).toHaveTextContent(/More Runs exist/)
  })
})
