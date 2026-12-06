import { beforeEach, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
const mocks = vi.hoisted(() => ({
  projects: vi.fn(),
  models: vi.fn(),
  harnesses: vi.fn(),
}))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock('@/lib/clients/projects', () => ({
  projects: {
    projects: { list: mocks.projects },
    delivery: {
      catalog: {
        models: mocks.models,
        harnesses: mocks.harnesses,
      },
    },
  },
}))
const { ReportLibraryFilters } = await import('./report-library-filters.js')
beforeEach(() => {
  mocks.projects.mockResolvedValue({
    data: { data: [{ id: 'project', name: 'Projects' }] },
    error: null,
  })
  mocks.models.mockResolvedValue({
    data: { data: [{ key: 'gpt-6.2-sol', name: 'GPT-6.2 Sol' }] },
    error: null,
  })
  mocks.harnesses.mockResolvedValue({
    data: { data: [{ key: 'codex-cli', name: 'Codex CLI' }] },
    error: null,
  })
})
it('uses named tenant project choices in the single Filter menu and preserves filters while resetting pagination', async () => {
  render(
    await ReportLibraryFilters({
      orgId: 'org',
      searchParams: Promise.resolve({
        q: 'retry',
        projectId: 'project',
        result: 'failed',
        startingAfter: 'old',
      }),
    })
  )
  expect(mocks.projects).toHaveBeenCalledWith('org')
  expect(screen.getByText('retry')).toBeInTheDocument()
  expect(screen.getByText('Projects')).toBeInTheDocument()
  expect(screen.getByText('failed')).toBeInTheDocument()

  fireEvent.click(screen.getByRole('button', { name: /Filter/ }))
  expect(screen.getByLabelText('Project')).toHaveValue('project')
  expect(screen.getByRole('option', { name: 'Projects' })).toHaveValue(
    'project'
  )
  expect(screen.getByLabelText('Search')).toHaveValue('retry')
  expect(screen.getByLabelText('Result')).toHaveValue('failed')
  expect(screen.getByRole('form', { name: 'Report filters' })).toHaveAttribute(
    'method',
    'get'
  )
  expect(document.querySelector('[name="startingAfter"]')).toBeNull()
})
it('keeps selected historical project and surfaces choice failure', async () => {
  mocks.projects.mockResolvedValue({
    data: null,
    error: { code: 'projects/not-found', message: 'Unavailable' },
  })
  render(
    await ReportLibraryFilters({
      orgId: 'org',
      searchParams: Promise.resolve({ projectId: 'historical' }),
    })
  )
  expect(screen.getByText('Project choices unavailable')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: /Filter/ }))
  expect(screen.getByLabelText('Project')).toHaveValue('historical')
})
it('labels the result filter as Result', async () => {
  render(
    await ReportLibraryFilters({
      orgId: 'org',
      searchParams: Promise.resolve({ result: 'failed' }),
    })
  )
  fireEvent.click(screen.getByRole('button', { name: /Filter/ }))
  expect(screen.getByLabelText('Result')).toHaveValue('failed')
  expect(screen.queryByLabelText('Goal')).not.toBeInTheDocument()
})
