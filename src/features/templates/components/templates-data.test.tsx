import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ list: vi.fn() }))

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/settings',
  useSearchParams: () => new URLSearchParams(),
}))

vi.mock('@/lib/clients/projects', () => ({
  projects: { projectTemplates: { list: mocks.list } },
}))

const { TemplatesData } = await import('./templates-data.js')

const TEMPLATE = {
  object: 'projects.project-template',
  teamId: null,
  id: 'tpl_1',
  key: 'agile-sprint',
  name: 'Agile sprint',
  description: 'Two-week delivery cadence',
  currentVersion: 2,
  sourceProjectId: null,
  counts: { goals: 4, taskLists: 2, workItems: 12, dependencies: 3 },
  createdAt: 1788220800,
  updatedAt: 1788220800,
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.list.mockResolvedValue({
    data: { object: 'list', data: [TEMPLATE] },
    error: null,
  })
})

describe('TemplatesData', () => {
  it('lists the templates with their keys and versions', async () => {
    render(await TemplatesData({ orgId: 'org_1' }))

    // One responsive table: the name renders once.
    expect(screen.getAllByText('Agile sprint')).toHaveLength(1)
    expect(screen.getByText('agile-sprint')).toBeInTheDocument()
    expect(screen.getByText('v2')).toBeInTheDocument()
  })

  it('banners a list that could not be read', async () => {
    mocks.list.mockResolvedValue({
      data: null,
      error: {
        code: 'projects/tenant-not-found',
        message: 'That organization does not exist.',
      },
    })

    render(await TemplatesData({ orgId: 'org_1' }))

    expect(
      screen.getByText('Templates could not be loaded')
    ).toBeInTheDocument()
  })
})
