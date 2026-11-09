// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import WorkIssuesExhibit from './work-issues.js'
import WorkDependenciesExhibit from './work-dependencies.js'
import PrStatusExhibit from './pr-status.js'
import RunProgressExhibit from './run-progress.js'
import { ExhibitPlanProvider } from '../plan-context.js'
import { codeClient } from '@/lib/client/code'
import { deliveryClient } from '@/lib/client/delivery'
import type { CodePullRequest } from '@876/projects/code'
import type { Run, RunTask, Execution } from '@876/projects/contracts'

const mockResolve = vi.fn()

vi.mock('@/lib/client/references', () => ({
  createReferenceResolver: () => mockResolve,
}))

vi.mock('@/lib/client/code', () => ({
  codeClient: {
    projectPullRequest: vi.fn(),
  },
}))

vi.mock('@/lib/client/delivery', () => ({
  deliveryClient: {
    retrieveRun: vi.fn(),
    listTasks: vi.fn(),
    listExecutions: vi.fn(),
  },
}))

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('Work-aware exhibits renderers', () => {
  describe('work.issues', () => {
    it('renders resolved issues with identifier, status dot, and assignee', async () => {
      mockResolve.mockImplementation(async (_kind: string, id: string) => {
        if (id === 'iss_1') {
          return {
            title: 'PROJ-1 · First export task',
            identifier: 'PROJ-1',
            status: 'in-progress',
            url: '/issues/iss_1',
            assignee: 'Ada Lovelace',
          }
        }
        return null
      })

      render(
        <WorkIssuesExhibit
          data={{
            issues: [{ id: 'iss_1', label: 'Export task 1' }],
          }}
        />
      )

      await waitFor(() => {
        expect(screen.getByText(/PROJ-1/)).toBeInTheDocument()
      })
      expect(screen.getByText(/First export task/)).toBeInTheDocument()
      expect(screen.getByText(/Ada Lovelace/)).toBeInTheDocument()
      expect(mockResolve).toHaveBeenCalledTimes(1)
      const link = screen.getByRole('link', { name: /PROJ-1/i })
      expect(link).toHaveAttribute('href', '/issues/iss_1')
    })

    it('renders unavailable state with author label and Unavailable when resolver rejects or returns null', async () => {
      mockResolve.mockResolvedValue(null)

      render(
        <WorkIssuesExhibit
          data={{
            issues: [{ id: 'iss_unauth', label: 'Secret Issue' }],
          }}
        />
      )

      await waitFor(() => {
        expect(screen.getByText('Secret Issue')).toBeInTheDocument()
      })
      expect(screen.getByText('Unavailable')).toBeInTheDocument()
      // Never leaks resolved data or real title
      expect(screen.queryByText(/PROJ-/)).not.toBeInTheDocument()
    })
  })

  describe('work.dependencies', () => {
    it('renders nodes with resolved status and links', async () => {
      mockResolve.mockImplementation(async (_kind: string, id: string) => {
        return {
          title: `PROJ-${id} · Item`,
          identifier: `PROJ-${id}`,
          status: 'completed',
          url: `/issues/${id}`,
        }
      })

      render(
        <WorkDependenciesExhibit
          data={{
            issues: [
              { id: 'iss_a', label: 'Node A' },
              { id: 'iss_b', label: 'Node B' },
            ],
            edges: [{ from: 'iss_a', to: 'iss_b', label: 'depends on' }],
          }}
        />
      )

      await waitFor(() => {
        expect(screen.getAllByText('Node A').length).toBeGreaterThan(0)
      })
      expect(screen.getAllByText('Node B').length).toBeGreaterThan(0)
      expect(mockResolve).toHaveBeenCalledTimes(2)
      const linkA = screen.getByRole('link', { name: 'Node A' })
      expect(linkA).toHaveAttribute('href', '/issues/iss_a')
    })

    it('marks unavailable nodes with author label and Unavailable', async () => {
      mockResolve.mockRejectedValue(new Error('Access denied'))

      render(
        <WorkDependenciesExhibit
          data={{
            issues: [{ id: 'iss_forbidden', label: 'Private Node' }],
            edges: [],
          }}
        />
      )

      await waitFor(() => {
        expect(screen.getAllByText('Private Node').length).toBeGreaterThan(0)
      })
      expect(screen.getByText('Unavailable')).toBeInTheDocument()
    })
  })

  describe('pr.status', () => {
    const mockPr = {
      id: 'pr_123',
      number: 42,
      title: 'feat: background jobs',
      state: 'open',
      url: 'https://github.com/org/repo/pull/42',
      repositoryName: 'repo',
      headBranch: 'feat/jobs',
      baseBranch: 'main',
      authorLogin: 'ada',
      reviewState: 'APPROVED',
      checksState: 'PASSING',
      checks: { total: 3, pending: 0, failed: 0, state: 'PASSING' },
      reviewers: [{ login: 'grace', state: 'APPROVED', bot: false }],
      previews: [],
      createdAt: '2026-11-01T00:00:00Z',
      updatedAt: '2026-11-01T00:00:00Z',
    }

    it('renders resolved pull request with reviewState, check rollup, reviewers, and links', async () => {
      vi.mocked(codeClient.projectPullRequest).mockResolvedValue({
        data: mockPr as unknown as CodePullRequest,
        error: null,
      })

      render(
        <ExhibitPlanProvider
          value={{
            projectId: 'proj_1',
            planId: 'plan_1',
            revisionId: 'rev_1',
          }}
        >
          <PrStatusExhibit
            data={{
              id: 'pr_123',
              label: 'Author PR label',
            }}
          />
        </ExhibitPlanProvider>
      )

      await waitFor(() => {
        expect(screen.getByText(/42/)).toBeInTheDocument()
      })
      expect(screen.getByText('APPROVED')).toBeInTheDocument()
      expect(screen.getByText(/PASSING/)).toBeInTheDocument()
      expect(screen.getByText(/3 total/)).toBeInTheDocument()
      expect(screen.getByText('grace')).toBeInTheDocument()
      const link = screen.getByRole('link', { name: /42/i })
      expect(link).toHaveAttribute(
        'href',
        'https://github.com/org/repo/pull/42'
      )

      // Confirms no diffs or comment text leaked
      expect(screen.queryByText(/diff --git/)).not.toBeInTheDocument()
    })

    it('renders unavailable when PR is missing or unauthorized', async () => {
      vi.mocked(codeClient.projectPullRequest).mockResolvedValue({
        data: null,
        error: {
          code: 'projects/github-pull-request-not-found',
          message: 'Not found',
        },
      })

      render(
        <PrStatusExhibit
          data={{
            id: 'pr_unauth',
            label: 'Secret PR Reference',
          }}
        />
      )

      await waitFor(() => {
        expect(screen.getByText('Secret PR Reference')).toBeInTheDocument()
      })
      expect(screen.getByText('Unavailable')).toBeInTheDocument()
      expect(screen.queryByText(/PR #/)).not.toBeInTheDocument()
    })
  })

  describe('run.progress', () => {
    it('renders run status, tasks, and execution, and shows no transcripts', async () => {
      vi.mocked(deliveryClient.retrieveRun).mockResolvedValue({
        data: {
          id: 'run_42',
          number: 7,
          title: 'Implement export jobs',
          status: 'implementing',
          branch: 'feat/jobs',
          tasksTotal: 2,
          tasksCompleted: 1,
          startedAt: '2026-11-01T00:00:00Z',
        } as unknown as Run,
        error: null,
      })
      vi.mocked(deliveryClient.listTasks).mockResolvedValue({
        data: [
          {
            id: 'task_1',
            runId: 'run_42',
            title: 'Define schema',
            status: 'completed',
          } as unknown as RunTask,
          {
            id: 'task_2',
            runId: 'run_42',
            title: 'Implement runner',
            status: 'in-progress',
          } as unknown as RunTask,
        ],
        error: null,
      })
      vi.mocked(deliveryClient.listExecutions).mockResolvedValue({
        data: [
          {
            id: 'exec_1',
            runId: 'run_42',
            status: 'running',
            agent: 'agent-codex',
            summary: 'Implementing runner task',
          } as unknown as Execution,
        ],
        error: null,
      })

      render(
        <RunProgressExhibit
          data={{
            id: 'run_42',
            label: 'Delivery run 42',
          }}
        />
      )

      await waitFor(() => {
        expect(
          screen.getByText(/Implement export jobs · attempt 7/)
        ).toBeInTheDocument()
      })
      expect(screen.getByText('Define schema')).toBeInTheDocument()
      expect(screen.getByText('Implement runner')).toBeInTheDocument()
      expect(screen.getByText(/Execution exec_1/)).toBeInTheDocument()
      const link = screen.getByRole('link', {
        name: /Implement export jobs · attempt 7/i,
      })
      expect(link).toHaveAttribute('href', '/delivery/runs/run_42')

      // Confirms no transcripts are present
      expect(screen.queryByText(/transcript/i)).not.toBeInTheDocument()
    })

    it('renders unavailable when Run is missing or inaccessible', async () => {
      vi.mocked(deliveryClient.retrieveRun).mockResolvedValue({
        data: null,
        error: { code: 'projects/run-not-found', message: 'Not found' },
      })

      render(
        <RunProgressExhibit
          data={{
            id: 'run_missing',
            label: 'Author Run Label',
          }}
        />
      )

      await waitFor(() => {
        expect(screen.getByText('Author Run Label')).toBeInTheDocument()
      })
      expect(screen.getByText('Unavailable')).toBeInTheDocument()
      expect(screen.queryByText(/Run #/)).not.toBeInTheDocument()
    })
  })
})
