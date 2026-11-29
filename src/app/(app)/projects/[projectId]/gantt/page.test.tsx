/** @vitest-environment jsdom */

import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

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
  const { ProjectsTabStrip } =
    await import('@/design-system/layout/projects-tab-strip')
  return {
    ...actual,
    ProjectTabs: ({ projectId }: { projectId: string }) => (
      <ProjectsTabStrip tabs={actual.buildProjectTabs(projectId, [])} />
    ),
  }
})

vi.mock('next/navigation', () => ({
  usePathname: () => '/projects/prj_1/gantt',
  useRouter: () => ({ refresh: vi.fn() }),
}))

vi.mock('@/lib/auth/require-projects-context', () => ({
  requireAppAccess: vi.fn().mockResolvedValue(undefined),
  requireProjectsContext: vi
    .fn()
    .mockResolvedValue({ orgId: 'org_1', userId: 'usr_1' }),
}))

vi.mock('@/features/projects/components/gantt-data', () => ({
  GanttData: () => <div>Gantt data</div>,
}))

import ProjectGanttPage from './page.js'

describe('ProjectGanttPage', () => {
  it('renders the Gantt toolbar above the streamed timeline', async () => {
    render(
      await ProjectGanttPage({
        params: Promise.resolve({ projectId: 'prj_1' }),
        searchParams: Promise.resolve({}),
      })
    )

    expect(
      screen.getByRole('heading', { level: 1, name: 'Gantt' })
    ).toBeInTheDocument()
    expect(screen.getByText('Gantt data')).toBeInTheDocument()
  })

  it('links the project tabs to the overview and gantt routes', async () => {
    render(
      await ProjectGanttPage({
        params: Promise.resolve({ projectId: 'prj_1' }),
        searchParams: Promise.resolve({}),
      })
    )

    expect(screen.getByRole('link', { name: 'Overview' })).toHaveAttribute(
      'href',
      '/projects/prj_1'
    )
    // Gantt sits in the "More" disclosure.
    expect(screen.queryByRole('link', { name: 'Gantt' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'More' }))
    expect(screen.getByRole('link', { name: 'Gantt' })).toHaveAttribute(
      'href',
      '/projects/prj_1/gantt'
    )
  })
})
