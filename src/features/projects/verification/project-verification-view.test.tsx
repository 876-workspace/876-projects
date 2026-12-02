/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ProjectVerificationView } from './project-verification-view.js'
import type { ProjectVerificationData } from '@876/projects'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}))

const MOCK_DATA: ProjectVerificationData = {
  object: 'projects.project-verification',
  truncated: false,
  counts: {
    verified: 2,
    pending: 1,
    failed: 1,
    waived: 1,
  },
  rows: [
    {
      id: 'crit_1',
      kind: 'criterion',
      title: 'Must support OAuth2 refresh tokens',
      status: 'passed',
      friendlyStatus: 'Verified',
      isGitHubEvidence: false,
      externalUrl: null,
      criterion: {
        id: 'crit_1',
        description: 'Must support OAuth2 refresh tokens',
      },
      issue: {
        id: 'iss_1',
        identifier: 'AUTH-101',
        title: 'OAuth integration',
      },
      run: {
        id: 'run_1',
        number: 12,
        title: 'Run 12',
        status: 'completed',
      },
      check: null,
      runTrace: 'approximate',
      updatedAt: 1700000000,
    },
    {
      id: 'chk_1',
      kind: 'check',
      title: 'Jest auth test suite',
      status: 'failed',
      friendlyStatus: 'Failed',
      isGitHubEvidence: true,
      externalUrl: 'https://github.com/org/repo/actions/runs/123',
      criterion: null,
      issue: {
        id: 'iss_1',
        identifier: 'AUTH-101',
        title: 'OAuth integration',
      },
      run: {
        id: 'run_1',
        number: 12,
        title: 'Run 12',
        status: 'failed',
      },
      check: {
        id: 'chk_1',
        name: 'Jest auth test suite',
        command: 'pnpm test:auth',
        durationMs: 3400,
      },
      runTrace: 'exact',
      updatedAt: 1700000000,
    },
  ],
  byBucket: {
    verified: [
      {
        id: 'crit_1',
        kind: 'criterion',
        title: 'Must support OAuth2 refresh tokens',
        status: 'passed',
        friendlyStatus: 'Verified',
        isGitHubEvidence: false,
        externalUrl: null,
        criterion: {
          id: 'crit_1',
          description: 'Must support OAuth2 refresh tokens',
        },
        issue: {
          id: 'iss_1',
          identifier: 'AUTH-101',
          title: 'OAuth integration',
        },
        run: {
          id: 'run_1',
          number: 12,
          title: 'Run 12',
          status: 'completed',
        },
        check: null,
        runTrace: 'approximate',
        updatedAt: 1700000000,
      },
    ],
    pending: [],
    failed: [
      {
        id: 'chk_1',
        kind: 'check',
        title: 'Jest auth test suite',
        status: 'failed',
        friendlyStatus: 'Failed',
        isGitHubEvidence: true,
        externalUrl: 'https://github.com/org/repo/actions/runs/123',
        criterion: null,
        issue: {
          id: 'iss_1',
          identifier: 'AUTH-101',
          title: 'OAuth integration',
        },
        run: {
          id: 'run_1',
          number: 12,
          title: 'Run 12',
          status: 'failed',
        },
        check: {
          id: 'chk_1',
          name: 'Jest auth test suite',
          command: 'pnpm test:auth',
          durationMs: 3400,
        },
        runTrace: 'exact',
        updatedAt: 1700000000,
      },
    ],
    waived: [],
  },
}

describe('ProjectVerificationView', () => {
  afterEach(cleanup)

  it('renders status choices inside the single Filter menu and GitHub evidence badge', () => {
    render(<ProjectVerificationView projectId="proj_1" data={MOCK_DATA} />)

    fireEvent.click(screen.getByRole('button', { name: 'Filter' }))
    const statusSelect = screen.getByLabelText('Verification status')
    expect(statusSelect).toBeInTheDocument()
    expect(screen.getByRole('option', { name: /All/ })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: /Verified/ })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: /Failed/ })).toBeInTheDocument()

    // GitHub evidence badge
    expect(screen.getByText('GitHub Evidence')).toBeInTheDocument()

    // Trace elements
    expect(screen.getAllByText('AUTH-101').length).toBeGreaterThan(0)
    expect(
      screen.getAllByText(/AUTH-101 · Run 12 · attempt 12/).length
    ).toBeGreaterThan(0)
    expect(screen.getAllByText('Jest auth test suite').length).toBeGreaterThan(
      0
    )
  })

  it('filters rows when status is changed in the Filter menu and renders an active chip', () => {
    render(<ProjectVerificationView projectId="proj_1" data={MOCK_DATA} />)

    fireEvent.click(screen.getByRole('button', { name: 'Filter' }))
    fireEvent.change(screen.getByLabelText('Verification status'), {
      target: { value: 'verified' },
    })
    expect(
      screen.getByText('Must support OAuth2 refresh tokens')
    ).toBeInTheDocument()
    expect(screen.queryByText('Jest auth test suite')).not.toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Remove status filter' })
    ).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Verification status'), {
      target: { value: 'failed' },
    })
    expect(screen.getAllByText('Jest auth test suite').length).toBeGreaterThan(
      0
    )
    expect(
      screen.queryByText('Must support OAuth2 refresh tokens')
    ).not.toBeInTheDocument()
  })

  it('says when rows are truncated and that criterion Runs are approximate', () => {
    render(
      <ProjectVerificationView
        projectId="proj_1"
        data={{ ...MOCK_DATA, truncated: true }}
      />
    )
    expect(screen.getByRole('status')).toHaveTextContent(/Counts cover every/)
    expect(screen.getByText(/approximate trace/)).toBeInTheDocument()
  })
})
