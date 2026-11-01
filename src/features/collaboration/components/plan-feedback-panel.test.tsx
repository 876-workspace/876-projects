// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { RichDoc } from '@876/projects/richdoc'
import type { PlanFeedback } from '@876/projects/contracts'

vi.mock('@/lib/client/plan-feedback', () => ({
  planFeedbackClient: {
    list: vi.fn(),
    create: vi.fn(),
    resolve: vi.fn(),
  },
}))

import { planFeedbackClient } from '@/lib/client/plan-feedback'
import { PlanFeedbackPanel } from './plan-feedback-panel.js'

const mockList = vi.mocked(planFeedbackClient.list)
const mockCreate = vi.mocked(planFeedbackClient.create)
const mockResolve = vi.mocked(planFeedbackClient.resolve)

const testDoc: RichDoc = {
  schema: '876.richdoc',
  version: 1,
  blocks: [
    {
      id: 'h1',
      type: 'heading',
      data: {
        level: 2,
        content: [{ type: 'text', text: 'Architecture Overview' }],
      },
    },
    {
      id: 'd1',
      type: 'decision',
      data: {
        title: [{ type: 'text', text: 'Storage Backend' }],
        content: [{ type: 'text', text: 'Select storage' }],
        status: 'proposed',
        options: [
          { id: 'opt_s3', label: 'AWS S3' },
          { id: 'opt_r2', label: 'Cloudflare R2' },
        ],
      },
    },
  ],
}

function mockListResponse(items: PlanFeedback[] = []) {
  return {
    data: {
      object: 'list' as const,
      data: items,
      has_more: false,
      total_count: items.length,
      url: '/feedback',
    },
    error: null,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  mockList.mockResolvedValue(mockListResponse([]))
})

describe('PlanFeedbackPanel', () => {
  it('shows empty state with one short line when there is no feedback', async () => {
    render(
      <PlanFeedbackPanel
        projectId="prj_1"
        planId="plan_1"
        revisionId="wrv_1"
        doc={testDoc}
        canEdit={false}
      />
    )

    await waitFor(() => {
      expect(
        screen.getByText('No feedback yet for this revision.')
      ).toBeInTheDocument()
    })
    expect(screen.getByText('Feedback (0)')).toBeInTheDocument()
  })

  it('renders feedback items (decisions and comments) with authors linking to anchors', async () => {
    mockList.mockResolvedValueOnce(
      mockListResponse([
        {
          object: 'projects.plan-feedback',
          id: 'fb_dec_1',
          planId: 'plan_1',
          revisionId: 'wrv_1',
          blockId: 'd1',
          kind: 'decision',
          payload: { optionId: 'opt_r2' },
          authorUserId: 'usr_alice',
          createdAt: 100,
        },
        {
          object: 'projects.plan-feedback',
          id: 'fb_com_1',
          planId: 'plan_1',
          revisionId: 'wrv_1',
          blockId: 'h1',
          kind: 'comment',
          payload: {
            contentFormat: 'markdown',
            body: 'Review latency requirements',
          },
          authorUserId: 'usr_bob',
          createdAt: 200,
        },
      ])
    )

    render(
      <PlanFeedbackPanel
        projectId="prj_1"
        planId="plan_1"
        revisionId="wrv_1"
        doc={testDoc}
        canEdit={true}
      />
    )

    await waitFor(() => {
      expect(screen.getByText('Feedback (2)')).toBeInTheDocument()
    })

    // Decision block title + chosen label
    const decisionLink = screen.getByRole('link', {
      name: 'Storage Backend: Cloudflare R2',
    })
    expect(decisionLink).toHaveAttribute('href', '#rd-d1')
    expect(screen.getByText('usr_alice')).toBeInTheDocument()

    // Comment body
    const commentLink = screen.getByRole('link', {
      name: 'Review latency requirements',
    })
    expect(commentLink).toHaveAttribute('href', '#rd-h1')
    expect(screen.getByText('usr_bob')).toBeInTheDocument()

    // Mark resolved action is visible for canEdit={true}
    expect(
      screen.getAllByRole('button', { name: 'Mark resolved' })
    ).toHaveLength(2)
  })

  it('hides mark resolved action when canEdit is false', async () => {
    mockList.mockResolvedValueOnce(
      mockListResponse([
        {
          object: 'projects.plan-feedback',
          id: 'fb_com_1',
          planId: 'plan_1',
          revisionId: 'wrv_1',
          blockId: 'h1',
          kind: 'comment',
          payload: { contentFormat: 'markdown', body: 'Note' },
          authorUserId: 'usr_bob',
          createdAt: 100,
        },
      ])
    )

    render(
      <PlanFeedbackPanel
        projectId="prj_1"
        planId="plan_1"
        revisionId="wrv_1"
        doc={testDoc}
        canEdit={false}
      />
    )

    await waitFor(() => {
      expect(screen.getByText('Note')).toBeInTheDocument()
    })
    expect(screen.queryByRole('button', { name: 'Mark resolved' })).toBeNull()
  })

  it('submits a comment with target block selector', async () => {
    mockCreate.mockResolvedValueOnce({
      data: {
        object: 'projects.plan-feedback',
        id: 'fb_new',
        planId: 'plan_1',
        revisionId: 'wrv_1',
        blockId: 'h1',
        kind: 'comment',
        payload: { contentFormat: 'markdown', body: 'Great overview' },
        authorUserId: 'usr_1',
        createdAt: 300,
      },
      error: null,
    })

    render(
      <PlanFeedbackPanel
        projectId="prj_1"
        planId="plan_1"
        revisionId="wrv_1"
        doc={testDoc}
        canEdit={true}
      />
    )

    await waitFor(() => {
      expect(screen.getByLabelText('Select block')).toBeInTheDocument()
    })

    // Target block options include heading and decision
    const select = screen.getByLabelText('Select block')
    expect(
      screen.getByRole('option', { name: 'Heading: Architecture Overview' })
    ).toBeInTheDocument()
    expect(
      screen.getByRole('option', { name: 'Decision: Storage Backend' })
    ).toBeInTheDocument()

    fireEvent.change(select, { target: { value: 'h1' } })

    const textarea = screen.getByLabelText('Comment text')
    fireEvent.change(textarea, { target: { value: 'Great overview' } })

    const submitBtn = screen.getByRole('button', { name: 'Submit' })
    fireEvent.click(submitBtn)

    await waitFor(() => {
      expect(mockCreate).toHaveBeenCalledWith('prj_1', 'plan_1', {
        revisionId: 'wrv_1',
        blockId: 'h1',
        kind: 'comment',
        payload: {
          contentFormat: 'markdown',
          body: 'Great overview',
        },
      })
    })

    expect(
      await screen.findByRole('link', { name: 'Great overview' })
    ).toBeInTheDocument()
    expect(textarea).toHaveValue('')
  })

  it('shows failure when submitting comment fails', async () => {
    mockCreate.mockResolvedValueOnce({
      data: null,
      error: {
        code: 'projects/internal-error',
        message: 'Comment creation failed.',
      },
    })

    render(
      <PlanFeedbackPanel
        projectId="prj_1"
        planId="plan_1"
        revisionId="wrv_1"
        doc={testDoc}
        canEdit={true}
      />
    )

    await waitFor(() => {
      expect(screen.getByLabelText('Comment text')).toBeInTheDocument()
    })

    fireEvent.change(screen.getByLabelText('Comment text'), {
      target: { value: 'Will fail' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Submit' }))

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Comment creation failed.'
      )
    })
  })

  it('resolves feedback item and updates open count', async () => {
    mockList.mockResolvedValueOnce(
      mockListResponse([
        {
          object: 'projects.plan-feedback',
          id: 'fb_com_1',
          planId: 'plan_1',
          revisionId: 'wrv_1',
          blockId: 'h1',
          kind: 'comment',
          payload: { contentFormat: 'markdown', body: 'Fix this' },
          authorUserId: 'usr_bob',
          createdAt: 100,
        },
      ])
    )

    mockResolve.mockResolvedValueOnce({
      data: {
        object: 'projects.plan-feedback',
        id: 'fb_com_1',
        planId: 'plan_1',
        revisionId: 'wrv_1',
        blockId: 'h1',
        kind: 'comment',
        payload: { contentFormat: 'markdown', body: 'Fix this' },
        authorUserId: 'usr_bob',
        resolvedByRevisionId: 'wrv_1',
        createdAt: 100,
      },
      error: null,
    })

    render(
      <PlanFeedbackPanel
        projectId="prj_1"
        planId="plan_1"
        revisionId="wrv_1"
        doc={testDoc}
        canEdit={true}
      />
    )

    await waitFor(() => {
      expect(screen.getByText('Feedback (1)')).toBeInTheDocument()
    })

    const resolveBtn = screen.getByRole('button', { name: 'Mark resolved' })
    fireEvent.click(resolveBtn)

    await waitFor(() => {
      expect(mockResolve).toHaveBeenCalledWith('prj_1', 'plan_1', 'fb_com_1', {
        revisionId: 'wrv_1',
      })
    })

    await waitFor(() => {
      expect(screen.getByText('Feedback (0)')).toBeInTheDocument()
      expect(screen.getByText('Resolved')).toBeInTheDocument()
    })
  })

  it('copies prompt including saved feedback as plain text', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    })

    mockList.mockResolvedValueOnce(
      mockListResponse([
        {
          object: 'projects.plan-feedback',
          id: 'fb_dec_1',
          planId: 'plan_1',
          revisionId: 'wrv_1',
          blockId: 'd1',
          kind: 'decision',
          payload: { optionId: 'opt_r2' },
          authorUserId: 'usr_alice',
          createdAt: 100,
        },
        {
          object: 'projects.plan-feedback',
          id: 'fb_com_1',
          planId: 'plan_1',
          revisionId: 'wrv_1',
          blockId: 'h1',
          kind: 'comment',
          payload: { contentFormat: 'markdown', body: 'Note on architecture' },
          authorUserId: 'usr_bob',
          createdAt: 200,
        },
      ])
    )

    render(
      <PlanFeedbackPanel
        projectId="prj_1"
        planId="plan_1"
        revisionId="wrv_1"
        doc={testDoc}
        canEdit={true}
        planTitle="Migration Plan"
        revisionNumber={1}
      />
    )

    await waitFor(() => {
      expect(screen.getByText('Feedback (2)')).toBeInTheDocument()
    })

    const copyBtn = screen.getByRole('button', { name: 'Copy as prompt' })
    fireEvent.click(copyBtn)

    await waitFor(() => {
      expect(writeText).toHaveBeenCalled()
      expect(screen.getByText('Copied')).toBeInTheDocument()
    })

    const copied = writeText.mock.calls[0]?.[0] as string
    expect(copied).toContain('Plan: Migration Plan (plan_1)')
    expect(copied).toContain('Revision: 1')
    expect(copied).toContain('Storage Backend: Cloudflare R2')
    expect(copied).toContain('Comment on h1 (usr_bob): Note on architecture')
  })
})
