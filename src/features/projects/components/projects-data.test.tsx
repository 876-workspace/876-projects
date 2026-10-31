import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  list: vi.fn(),
  requireContext: vi.fn(),
}))

vi.mock('@/lib/auth/require-projects-context', () => ({
  requireProjectsContext: mocks.requireContext,
}))

vi.mock('@/lib/clients/projects', () => ({
  projects: { projects: { list: mocks.list } },
}))

vi.mock('@/features/projects/member-labels', () => ({
  loadMemberLabels: async () => ({ labels: {}, error: null }),
}))

vi.mock('@/components/ui/components/app-error', () => ({
  AppError: ({ title }: { title: string }) => <div>{title}</div>,
}))

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), back: vi.fn(), refresh: vi.fn() }),
}))

import { ProjectsData } from './projects-data.js'

const ALPHA = {
  id: 'project_1',
  name: 'Alpha',
  key: 'ALP',
  description: 'First project',
  leadUserId: null,
  leadMembershipId: null,
  priority: 'none',
  startDatePrecision: 'day',
  targetDatePrecision: 'day',
  revision: 0,
  status: 'active',
  health: 'on-track',
  targetDate: null,
}

describe('ProjectsData', () => {
  beforeEach(() => {
    mocks.list.mockReset()
    mocks.requireContext.mockResolvedValue({ orgId: 'org_1' })
  })

  it('bounds the active project request and gives it a deadline', async () => {
    const signal = new AbortController().signal
    const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(signal)
    mocks.list.mockResolvedValue({
      data: { data: [ALPHA] },
      error: null,
    })

    try {
      const markup = renderToStaticMarkup(
        await ProjectsData({ status: 'active' })
      )

      expect(timeout).toHaveBeenCalledWith(10_000)
      expect(mocks.list).toHaveBeenCalledWith('org_1', {
        status: 'active',
        limit: 100,
        signal,
      })
      expect(markup).toContain('Alpha')
    } finally {
      timeout.mockRestore()
    }
  })

  it('keeps a failed list visible as an error instead of an empty success', async () => {
    mocks.list.mockResolvedValue({
      data: null,
      error: { code: 'network/offline', message: 'Unavailable' },
    })

    const markup = renderToStaticMarkup(await ProjectsData({ status: 'all' }))

    expect(mocks.list).toHaveBeenCalledWith(
      'org_1',
      expect.objectContaining({ status: undefined, limit: 100 })
    )
    expect(markup).toContain('Some project data could not be loaded')
  })

  it('renders the local table with status and health', async () => {
    mocks.list.mockResolvedValue({
      data: { data: [ALPHA] },
      error: null,
    })

    const markup = renderToStaticMarkup(await ProjectsData({ status: 'all' }))

    expect(markup).toContain('href="/projects/project_1"')
    expect(markup).toContain('Active')
    expect(markup).toContain('On track')
    expect(markup).toContain('ALP')
  })

  it('renders a quiet empty state with a creation action', async () => {
    mocks.list.mockResolvedValue({ data: { data: [] }, error: null })

    const markup = renderToStaticMarkup(await ProjectsData({ status: 'all' }))

    expect(markup).toContain('No projects yet')
    expect(markup).toContain('href="/projects/new"')
  })
  it('keeps the route label accessible without repeating its heading', async () => {
    mocks.list.mockResolvedValue({ data: { data: [ALPHA] }, error: null })

    const markup = renderToStaticMarkup(
      await ProjectsData({ status: 'active' })
    )

    expect(markup).toContain('aria-label="Projects"')
    expect(markup).not.toContain('<h2')
    expect(markup).toContain('1 project in this view')
  })
})
