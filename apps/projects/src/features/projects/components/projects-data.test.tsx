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

vi.mock('@876/projects-ui/project-list', () => ({
  ProjectsTable: ({ projects }: { projects: readonly { name: string }[] }) => (
    <div>{projects.map((project) => project.name).join(', ')}</div>
  ),
}))

vi.mock('@876/ui/app-error', () => ({
  AppError: ({ title }: { title: string }) => <div>{title}</div>,
}))

import { ProjectsData } from './projects-data'

describe('ProjectsData', () => {
  beforeEach(() => {
    mocks.list.mockReset()
    mocks.requireContext.mockResolvedValue({ orgId: 'org_1' })
  })

  it('bounds the active project request and gives it a deadline', async () => {
    const signal = new AbortController().signal
    const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(signal)
    mocks.list.mockResolvedValue({
      data: { data: [{ name: 'Alpha' }] },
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
})
