import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  retrieve: vi.fn(),
  versions: vi.fn(),
  notFound: vi.fn(),
  replace: vi.fn(),
}))

vi.mock('@/lib/clients/projects', () => ({
  projects: {
    projectTemplates: { retrieve: mocks.retrieve, versions: mocks.versions },
  },
}))
vi.mock('next/navigation', () => ({
  notFound: mocks.notFound,
  useRouter: () => ({
    replace: mocks.replace,
    push: vi.fn(),
    back: vi.fn(),
    refresh: vi.fn(),
  }),
}))
vi.mock('./template-preview-data.js', () => ({
  TemplatePreviewData: () => <div data-testid="template-preview" />,
}))

const { TemplateDetailData } = await import('./template-detail-data.js')

const TEMPLATE = {
  object: 'projects.project-template',
  teamId: null,
  id: 'tpl_1',
  key: 'agile-sprint',
  name: 'Agile sprint',
  description: 'Two-week delivery cadence',
  currentVersion: 3,
  sourceProjectId: null,
  counts: { goals: 4, taskLists: 2, workItems: 12, dependencies: 3 },
  createdAt: 1788220800,
  updatedAt: 1788220800,
}

const VERSIONS = {
  object: 'list',
  data: [
    {
      object: 'projects.project-template-version',
      id: 'ver_3',
      templateId: 'tpl_1',
      version: 3,
      createdAt: 1788220800,
    },
  ],
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.retrieve.mockResolvedValue({ data: TEMPLATE, error: null })
  mocks.versions.mockResolvedValue({ data: VERSIONS, error: null })
})

describe('TemplateDetailData', () => {

  it('answers a template that does not exist with not-found', async () => {
    mocks.retrieve.mockResolvedValue({
      data: null,
      error: {
        code: 'projects/template-not-found',
        message: 'That template does not exist.',
      },
    })

    render(
      await TemplateDetailData({
        orgId: 'org_1',
        templateId: 'tpl_missing',
        start: undefined,
      })
    )

    expect(mocks.notFound).toHaveBeenCalled()
  })

  it('banners a template that could not be read', async () => {
    mocks.retrieve.mockResolvedValue({
      data: null,
      error: {
        code: 'projects/tenant-not-found',
        message: 'That organization does not exist.',
      },
    })

    render(
      await TemplateDetailData({
        orgId: 'org_1',
        templateId: 'tpl_1',
        start: undefined,
      })
    )

    expect(
      screen.getByText('The template could not be loaded')
    ).toBeInTheDocument()
    expect(mocks.notFound).not.toHaveBeenCalled()
  })
})
