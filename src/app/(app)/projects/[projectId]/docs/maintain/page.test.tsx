/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  requireAppAccess: vi.fn(),
  docsBulkData: vi.fn(),
  push: vi.fn(),
  search: '',
  redirect: vi.fn((url: string): never => {
    throw new Error(`NEXT_REDIRECT:${url}`)
  }),
}))

vi.mock('next/navigation', () => ({
  redirect: mocks.redirect,
  useRouter: () => ({ push: mocks.push, replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/projects/prj_1/docs/maintain',
  useSearchParams: () => new URLSearchParams(mocks.search),
}))
vi.mock('@/lib/auth/require-projects-context', () => ({
  requireAppAccess: mocks.requireAppAccess,
  requireProjectsContext: async () => ({ orgId: 'org_1', userId: 'usr_1' }),
}))
vi.mock('@/lib/auth/access-context', () => ({
  canAccess: (context: { permissions?: string[] }, permission: string) =>
    Boolean(context.permissions?.includes(permission)),
  canAccessModule: (context: { modules?: string[] }, module: string) =>
    Boolean(context.modules?.includes(module)),
}))
vi.mock('@/lib/clients/projects', () => ({
  projects: {
    docs: {
      projectConfig: vi
        .fn()
        .mockResolvedValue({ data: null, error: { message: 'stub' } }),
      coverage: vi
        .fn()
        .mockResolvedValue({ data: null, error: { message: 'stub' } }),
    },
    software: {
      overview: vi
        .fn()
        .mockResolvedValue({ data: null, error: { message: 'stub' } }),
      list: vi.fn().mockResolvedValue({
        data: { data: [], has_more: false },
        error: null,
      }),
    },
  },
}))
vi.mock('../../_components/project-breadcrumb.js', () => ({
  ProjectBreadcrumb: () => <nav aria-label="Breadcrumb" />,
}))
vi.mock('../../_components/project-tabs.js', () => ({
  ProjectTabs: () => <nav aria-label="Project tabs" />,
}))
vi.mock('@/features/docs/components/docs-mode-toggle', () => ({
  DocsModeToggle: () => <div data-testid="docs-mode-toggle" />,
}))
vi.mock('@/features/docs/components/docs-bulk-data', () => ({
  DocsBulkData: (props: Record<string, unknown>) => {
    mocks.docsBulkData(props)
    return <section data-testid="docs-bulk-data" />
  },
}))
vi.mock('@/features/docs/components/docs-sources', () => ({
  DocsSources: () => null,
}))
vi.mock('@/features/docs/components/docs-category-settings', () => ({
  DocsCategorySettings: () => null,
}))
vi.mock('@/features/projects/docs/project-docs-readiness-data', () => ({
  ProjectDocsReadinessData: () => null,
}))
vi.mock('./_components/entity-coverage-data', () => ({
  EntityCoverageData: () => null,
}))

const { default: DocsMaintainPage } = await import('./page.js')

beforeEach(() => {
  vi.clearAllMocks()
  mocks.search = ''
  mocks.requireAppAccess.mockResolvedValue({
    permissions: ['docs.maintain'],
    modules: ['projects', 'documentation'],
  })
})

afterEach(cleanup)

describe('DocsMaintainPage', () => {
  it('enforces docs.maintain and mounts DocsBulkData with includeArchived from searchParams', async () => {
    render(
      await DocsMaintainPage({
        params: Promise.resolve({ projectId: 'prj_1' }),
        searchParams: Promise.resolve({ includeArchived: 'true' }),
      })
    )

    expect(mocks.requireAppAccess).toHaveBeenCalledWith({
      module: 'projects',
    })
    expect(mocks.redirect).not.toHaveBeenCalled()
    expect(screen.getByTestId('docs-bulk-data')).toBeInTheDocument()
    expect(mocks.docsBulkData).toHaveBeenCalledWith({
      orgId: 'org_1',
      projectId: 'prj_1',
      userId: 'usr_1',
      base: '/projects/prj_1/docs',
      canMaintain: true,
      initialShowArchived: true,
    })
  })

  it('passes canMaintain={false} to DocsBulkData when access has docs.maintain but lacks the documentation module', async () => {
    mocks.requireAppAccess.mockResolvedValue({
      permissions: ['docs.maintain'],
      modules: ['projects'],
    })

    render(
      await DocsMaintainPage({
        params: Promise.resolve({ projectId: 'prj_1' }),
        searchParams: Promise.resolve({}),
      })
    )

    expect(mocks.docsBulkData).toHaveBeenCalledWith({
      orgId: 'org_1',
      projectId: 'prj_1',
      userId: 'usr_1',
      base: '/projects/prj_1/docs',
      canMaintain: false,
      initialShowArchived: false,
    })
  })

  it('redirects a reader without docs.maintain to the project docs reader instead of /no-access (D4)', async () => {
    mocks.requireAppAccess.mockResolvedValue({
      permissions: ['projects.view'],
      modules: ['projects', 'documentation'],
    })

    await expect(
      DocsMaintainPage({
        params: Promise.resolve({ projectId: 'prj_1' }),
        searchParams: Promise.resolve({}),
      })
    ).rejects.toThrow('NEXT_REDIRECT:/projects/prj_1/docs')

    expect(mocks.requireAppAccess).toHaveBeenCalledWith({
      module: 'projects',
    })
    expect(mocks.redirect).toHaveBeenCalledWith('/projects/prj_1/docs')
    expect(mocks.docsBulkData).not.toHaveBeenCalled()
  })

  it('consolidates review_state into the single Filter menu and drops pagination cursors', async () => {
    mocks.search =
      'q=auth&kind=feature&review_state=proposed&starting_after=ent_50&includeArchived=true'
    render(
      await DocsMaintainPage({
        params: Promise.resolve({ projectId: 'prj_1' }),
        searchParams: Promise.resolve({
          q: 'auth',
          kind: 'feature',
          review_state: 'proposed',
          starting_after: 'ent_50',
          includeArchived: 'true',
        }),
      })
    )

    expect(
      screen.getByRole('link', { name: 'Remove review state filter' })
    ).toHaveAttribute(
      'href',
      '/projects/prj_1/docs/maintain?q=auth&kind=feature&includeArchived=true'
    )

    fireEvent.click(screen.getByRole('button', { name: /Filter/ }))
    const select = await screen.findByLabelText('Review state')
    fireEvent.change(select, {
      target: { value: 'accepted' },
    })
    expect(mocks.push).toHaveBeenCalledWith(
      '/projects/prj_1/docs/maintain?q=auth&kind=feature&review_state=accepted&includeArchived=true'
    )
  })
})
