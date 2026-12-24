/** @vitest-environment jsdom */

import { render } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  requireAppAccess: vi.fn(),
  requireContext: vi.fn(),
}))

// The breadcrumb is an async server component that resolves the project
// name; the page tests render client-side, so it is stubbed.
vi.mock('../_components/project-breadcrumb.js', async () => {
  const { default: Link } = await import('next/link')
  return {
    ProjectBreadcrumb: () => (
      <nav aria-label="Breadcrumb">
        <Link href="/projects">Projects</Link>
      </nav>
    ),
  }
})

// ProjectTabs is an async server component (it reads module access); the
// page tests render client-side, so it is replaced by the same strip.
vi.mock('../_components/project-tabs.js', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../_components/project-tabs.js')>()
  const { RouteTabs } =
    await import('@/design-system/data/route-tabs')
  return {
    ...actual,
    ProjectTabs: ({ projectId }: { projectId: string }) => (
      <RouteTabs tabs={actual.buildProjectTabs(projectId, [])} />
    ),
  }
})

vi.mock('next/navigation', () => ({
  usePathname: () => '/projects/prj_1/time',
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }),
}))
vi.mock('@/lib/auth/require-projects-context', () => ({
  requireAppAccess: mocks.requireAppAccess,
  requireProjectsContext: mocks.requireContext,
}))
vi.mock('@/lib/auth/access-context', () => ({
  canAccess: (context: { permissions: string[] }, permission: string) =>
    context.permissions.includes(permission),
}))
vi.mock('@/features/time/components/project-time-data', () => ({
  ProjectTimeData: () => <div>Project time data</div>,
}))

import ProjectTimePage from './page.js'

function renderPage(searchParams: { entry?: string } = {}) {
  return ProjectTimePage({
    params: Promise.resolve({ projectId: 'prj_1' }),
    searchParams: Promise.resolve(searchParams),
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.requireAppAccess.mockResolvedValue({
    permissions: ['projects.view', 'projects.edit'],
  })
  mocks.requireContext.mockResolvedValue({ orgId: 'org_1', userId: 'usr_1' })
})

describe('ProjectTimePage', () => {
  it('guards the project’s time tab on the projects view permission', async () => {
    render(await renderPage())

    expect(mocks.requireAppAccess).toHaveBeenCalledWith({
      module: 'time-tracking',
      permission: 'projects.view',
    })
  })
})
