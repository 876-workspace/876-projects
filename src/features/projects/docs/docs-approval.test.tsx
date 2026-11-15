/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ refresh: vi.fn() }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
}))

import { approvalSummary, DocsApproval } from './docs-approval'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

const awaiting = {
  awaiting: true,
  since: 1_700_000_000,
  approvedBy: null,
  approvedAt: null,
}

describe('DocsApproval', () => {
  it('shows the Approve button only to a person who can maintain Docs', () => {
    const { rerender } = render(
      <DocsApproval
        projectId="prj_1"
        pageRef="pg_1"
        approval={awaiting}
        canApprove
      />
    )
    expect(
      screen.getByText('Waiting for approval since 14/11/2023')
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Approve' })).toBeInTheDocument()
    rerender(
      <DocsApproval
        projectId="prj_1"
        pageRef="pg_1"
        approval={awaiting}
        canApprove={false}
      />
    )
    expect(screen.getByText(/Waiting for approval since/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull()
  })

  it('names the approver and date after approval, with no button', () => {
    const approval = {
      awaiting: false,
      since: null,
      approvedBy: { id: 'mem_1', name: 'Ada Lovelace' },
      approvedAt: 1_700_086_400,
    }
    expect(approvalSummary(approval)).toBe(
      'Approved by Ada Lovelace on 15/11/2023'
    )
    render(
      <DocsApproval
        projectId="prj_1"
        pageRef="pg_1"
        approval={approval}
        canApprove
      />
    )
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull()
  })

  it('renders nothing for a page that never needed approval', () => {
    const { container } = render(
      <DocsApproval
        projectId="prj_1"
        pageRef="pg_1"
        approval={{
          awaiting: false,
          since: null,
          approvedBy: null,
          approvedAt: null,
        }}
        canApprove
      />
    )
    expect(container).toBeEmptyDOMElement()
  })

  it('posts the approval then refreshes, and surfaces a refusal', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ error: { message: 'Nothing to approve.' } }),
          {
            status: 409,
          }
        )
      )
      .mockResolvedValueOnce(new Response('{}', { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    render(
      <DocsApproval
        projectId="prj_1"
        pageRef="pg_1"
        approval={awaiting}
        canApprove
      />
    )
    await userEvent.click(screen.getByRole('button', { name: 'Approve' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Nothing to approve.'
    )
    expect(mocks.refresh).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Approve' }))
    await waitFor(() => expect(mocks.refresh).toHaveBeenCalledTimes(1))
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/projects/prj_1/docs/approve',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ pageRef: 'pg_1' }),
      })
    )
  })
})
