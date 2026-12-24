// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import WorkIssuesExhibit from './work-issues.js'
import WorkDependenciesExhibit from './work-dependencies.js'
import PrStatusExhibit from './pr-status.js'
import RunProgressExhibit from './run-progress.js'
import { codeClient } from '@/lib/client/code'
import { deliveryClient } from '@/lib/client/delivery'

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
