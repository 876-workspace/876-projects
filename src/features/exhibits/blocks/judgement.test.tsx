// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { RichDocDecisionData } from '@876/projects/richdoc'

vi.mock('@/lib/client/plan-feedback', () => ({
  planFeedbackClient: {
    create: vi.fn(),
    list: vi.fn(),
  },
}))

import { planFeedbackClient } from '@/lib/client/plan-feedback'
import { ExhibitPlanProvider } from '../plan-context.js'
import { DecisionBlock } from './judgement.js'

const mockCreate = vi.mocked(planFeedbackClient.create)
const mockList = vi.mocked(planFeedbackClient.list)

import type { PlanFeedback } from '@876/projects/contracts'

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

const decisionData: RichDocDecisionData = {
  title: [{ type: 'text', text: 'Select Queue Strategy' }],
  content: [{ type: 'text', text: 'Choose one of the strategies' }],
  status: 'proposed',
  options: [
    { id: 'opt_a', label: 'Strategy A', description: 'Immediate' },
    { id: 'opt_b', label: 'Strategy B', description: 'Batch' },
  ],
}

beforeEach(() => {
  vi.clearAllMocks()
  mockCreate.mockResolvedValue({
    data: {
      object: 'projects.plan-feedback',
      id: 'fb_1',
      planId: 'plan_1',
      revisionId: 'wrv_1',
      blockId: 'blk_d1',
      kind: 'decision',
      payload: { optionId: 'opt_b' },
      authorUserId: 'usr_1',
      createdAt: 100,
    },
    error: null,
  })
  mockList.mockResolvedValue(mockListResponse([]))
})

describe('DecisionBlock', () => {
  it('stays local when no plan context is present', async () => {
    render(<DecisionBlock data={decisionData} blockId="blk_d1" />)
    const optA = screen.getByRole('radio', { name: /Strategy A/i })
    expect(optA).not.toBeChecked()

    fireEvent.click(optA)
    expect(optA).toBeChecked()
    expect(mockCreate).not.toHaveBeenCalled()
    expect(mockList).not.toHaveBeenCalled()
    expect(screen.queryByText('Saving…')).toBeNull()
  })

  it('stays local when context has no revisionId', async () => {
    render(
      <ExhibitPlanProvider value={{ projectId: 'prj_1', planId: 'plan_1' }}>
        <DecisionBlock data={decisionData} blockId="blk_d1" />
      </ExhibitPlanProvider>
    )
    const optA = screen.getByRole('radio', { name: /Strategy A/i })
    fireEvent.click(optA)
    expect(optA).toBeChecked()
    expect(mockCreate).not.toHaveBeenCalled()
  })

  it('loads existing user selection on mount when revisionId is present', async () => {
    mockList.mockResolvedValueOnce(
      mockListResponse([
        {
          object: 'projects.plan-feedback',
          id: 'fb_0',
          planId: 'plan_1',
          revisionId: 'wrv_1',
          blockId: 'blk_d1',
          kind: 'decision',
          payload: { optionId: 'opt_b' },
          authorUserId: 'usr_1',
          createdAt: 100,
        },
      ])
    )

    render(
      <ExhibitPlanProvider
        value={{
          projectId: 'prj_1',
          planId: 'plan_1',
          revisionId: 'wrv_1',
          currentUserId: 'usr_1',
        }}
      >
        <DecisionBlock data={decisionData} blockId="blk_d1" />
      </ExhibitPlanProvider>
    )

    await waitFor(() => {
      expect(screen.getByRole('radio', { name: /Strategy B/i })).toBeChecked()
    })
    expect(mockList).toHaveBeenCalledWith(
      'prj_1',
      'plan_1',
      { revisionId: 'wrv_1' },
      expect.any(AbortSignal)
    )
  })

  it('saves selection through client and displays saving state when context is present', async () => {
    let resolveCreate: (
      value: Awaited<ReturnType<typeof planFeedbackClient.create>>
    ) => void = () => {}
    mockCreate.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveCreate = resolve
      })
    )

    const onFeedbackSaved = vi.fn()
    render(
      <ExhibitPlanProvider
        value={{
          projectId: 'prj_1',
          planId: 'plan_1',
          revisionId: 'wrv_1',
          currentUserId: 'usr_1',
          onFeedbackSaved,
        }}
      >
        <DecisionBlock data={decisionData} blockId="blk_d1" />
      </ExhibitPlanProvider>
    )

    const optB = screen.getByRole('radio', { name: /Strategy B/i })
    fireEvent.click(optB)

    expect(optB).toBeChecked()
    expect(screen.getByText('Saving…')).toBeInTheDocument()

    resolveCreate({
      data: {
        object: 'projects.plan-feedback',
        id: 'fb_saved',
        planId: 'plan_1',
        revisionId: 'wrv_1',
        blockId: 'blk_d1',
        kind: 'decision',
        payload: { optionId: 'opt_b' },
        authorUserId: 'usr_1',
        createdAt: 200,
      },
      error: null,
    })

    await waitFor(() => {
      expect(screen.queryByText('Saving…')).toBeNull()
    })
    expect(mockCreate).toHaveBeenCalledWith('prj_1', 'plan_1', {
      revisionId: 'wrv_1',
      blockId: 'blk_d1',
      kind: 'decision',
      payload: { optionId: 'opt_b' },
    })
    expect(onFeedbackSaved).toHaveBeenCalled()
  })

  it('shows failed state when save fails', async () => {
    mockCreate.mockResolvedValueOnce({
      data: null,
      error: { code: 'projects/network-error', message: 'Failed' },
    })

    render(
      <ExhibitPlanProvider
        value={{
          projectId: 'prj_1',
          planId: 'plan_1',
          revisionId: 'wrv_1',
        }}
      >
        <DecisionBlock data={decisionData} blockId="blk_d1" />
      </ExhibitPlanProvider>
    )

    const optA = screen.getByRole('radio', { name: /Strategy A/i })
    fireEvent.click(optA)

    await waitFor(() => {
      expect(screen.getByText('Failed to save')).toBeInTheDocument()
    })
  })
})
