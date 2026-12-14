/** @vitest-environment jsdom */

import { render } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  defaultViewRef: undefined as string | undefined,
  dataProps: [] as Array<{ status: string }>,
}))

vi.mock('next/navigation', () => ({
  usePathname: () => '/projects',
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}))

vi.mock('@/lib/personalization/view-preference-store', () => ({
  readPersonalViews: async () => ({
    data: {
      views: {
        'projects.status': { defaultViewRef: mocks.defaultViewRef ?? null, favoriteViewRefs: [] },
      },
      revision: 1,
    },
    error: null,
  }),
}))

vi.mock('@/lib/auth/require-projects-context', () => ({
  requireProjectsContext: async () => ({ orgId: 'org_1', userId: 'user_1' }),
  requireAppAccess: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('@/features/projects/components/projects-data', () => ({
  ProjectsData: (props: { status: string }) => {
    mocks.dataProps.push(props)
    return <div>Projects data</div>
  },
}))

import ProjectsPage from './page.js'

function renderPage(status?: string) {
  return ProjectsPage({
    searchParams: Promise.resolve(status ? { status } : {}),
  })
}

beforeEach(() => {
  mocks.dataProps.length = 0
  mocks.defaultViewRef = undefined
})

describe('ProjectsPage status filter', () => {
  it('defaults to Active when the status param is absent', async () => {
    render(await renderPage())

    expect(mocks.dataProps).toHaveLength(1)
    expect(mocks.dataProps[0].status).toBe('active')
  })

  it('passes all through so the list stays unfiltered', async () => {
    render(await renderPage('all'))

    expect(mocks.dataProps).toHaveLength(1)
    expect(mocks.dataProps[0].status).toBe('all')
  })

  it('uses the personal default only when status is absent', async () => {
    mocks.defaultViewRef = 'system:completed'
    const element = render(await renderPage())
    expect(mocks.dataProps.at(-1)?.status).toBe('completed')
    element.rerender(await renderPage('all'))
    expect(mocks.dataProps.at(-1)?.status).toBe('all')
  })

  it('keeps a chosen project status', async () => {
    render(await renderPage('paused'))

    expect(mocks.dataProps[0].status).toBe('paused')
  })

  it('falls back to Active for an unknown status', async () => {
    render(await renderPage('bogus'))

    expect(mocks.dataProps[0].status).toBe('active')
  })
})
