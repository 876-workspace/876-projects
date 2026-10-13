// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'

import {
  listOf,
  makeMilestone,
  makeMilestoneEvent,
  makeMilestoneField,
  makeMilestoneFieldValue,
  makeMilestoneSummary,
  makeProject,
} from '../test-fixtures'

const mocks = vi.hoisted(() => ({
  notFound: vi.fn(() => {
    throw new Error('not-found')
  }),
  retrieveMilestone: vi.fn(),
  retrieveProject: vi.fn(),
  retrieveSummary: vi.fn(),
  listComments: vi.fn(),
  listEvents: vi.fn(),
  listFields: vi.fn(),
  listValues: vi.fn(),
}))

vi.mock('next/navigation', () => ({
  notFound: mocks.notFound,
  usePathname: () => '/projects/milestones/ms_test',
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }),
}))

vi.mock('@/lib/clients/projects', () => ({
  projects: {
    milestones: {
      retrieve: mocks.retrieveMilestone,
      summary: { retrieve: mocks.retrieveSummary },
      comments: { list: mocks.listComments },
      events: { list: mocks.listEvents },
      customFields: {
        list: mocks.listFields,
        values: { list: mocks.listValues },
      },
    },
    projects: {
      retrieve: mocks.retrieveProject,
    },
  },
}))

import { MilestoneDetailData } from './milestone-detail-data'

const emptyList = { data: listOf([]), error: null }

afterEach(cleanup)

describe('MilestoneDetailData', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.retrieveMilestone.mockResolvedValue({
      data: makeMilestone(),
      error: null,
    })
    mocks.retrieveProject.mockResolvedValue({
      data: makeProject(),
      error: null,
    })
    mocks.retrieveSummary.mockResolvedValue({
      data: makeMilestoneSummary(),
      error: null,
    })
    mocks.listComments.mockResolvedValue(emptyList)
    mocks.listEvents.mockResolvedValue({
      data: listOf([makeMilestoneEvent()]),
      error: null,
    })
    mocks.listFields.mockResolvedValue({
      data: listOf([makeMilestoneField()]),
      error: null,
    })
    mocks.listValues.mockResolvedValue({
      data: listOf([makeMilestoneFieldValue()]),
      error: null,
    })
  })

  it('renders the milestone with project, progress, and custom fields', async () => {
    render(
      await MilestoneDetailData({
        organizationId: 'org_1',
        milestoneId: 'ms_test',
      })
    )

    expect(mocks.retrieveMilestone).toHaveBeenCalledWith('org_1', 'ms_test')
    expect(screen.getByText('Integration')).toBeInTheDocument()
    expect(screen.getByText('Falcon Heavy')).toBeInTheDocument()
    expect(screen.getByText('LC-39A')).toBeInTheDocument()
  })

  it('renders AppError when the milestone cannot be loaded', async () => {
    mocks.retrieveMilestone.mockResolvedValue({
      data: null,
      error: { code: 'projects/unavailable', message: 'boom' },
    })

    render(
      await MilestoneDetailData({
        organizationId: 'org_1',
        milestoneId: 'ms_test',
      })
    )

    expect(
      screen.getByText('Milestone could not be loaded')
    ).toBeInTheDocument()
  })

  it('calls notFound for an unknown milestone', async () => {
    mocks.retrieveMilestone.mockResolvedValue({
      data: null,
      error: { code: 'projects/milestone-not-found', message: 'missing' },
    })

    await expect(
      MilestoneDetailData({
        organizationId: 'org_1',
        milestoneId: 'ms_missing',
      })
    ).rejects.toThrow('not-found')
    expect(mocks.notFound).toHaveBeenCalled()
  })

  it('keeps the detail and banners enrichment failures', async () => {
    mocks.listEvents.mockResolvedValue({
      data: null,
      error: { code: 'projects/unavailable', message: 'boom' },
    })

    render(
      await MilestoneDetailData({
        organizationId: 'org_1',
        milestoneId: 'ms_test',
      })
    )

    expect(
      screen.getByText('Some milestone details could not be loaded')
    ).toBeInTheDocument()
    expect(screen.getByText('Integration')).toBeInTheDocument()
  })
})
