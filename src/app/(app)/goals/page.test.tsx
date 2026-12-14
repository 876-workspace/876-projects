/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  defaultViewRef: undefined as string | undefined,
  dataProps: [] as Array<{ project?: string; filterStatus: string }>,
}))

vi.mock('@/lib/personalization/view-preference-store', () => ({
  readPersonalViews: async () => ({
    data: {
      views: {
        'goals.status': { defaultViewRef: mocks.defaultViewRef ?? null, favoriteViewRefs: [] },
      },
      revision: 1,
    },
    error: null,
  }),
}))

vi.mock('next/navigation', () => ({
  usePathname: () => '/goals',
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}))

vi.mock('@/lib/auth/require-projects-context', () => ({
  requireProjectsContext: async () => ({ orgId: 'org_1', userId: 'user_1' }),
  requireAppAccess: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('@/features/projects/components/goal-list-data', () => ({
  GoalListData: (props: { project?: string; filterStatus: string }) => {
    mocks.dataProps.push(props)
    return <div>Goals data</div>
  },
}))

import GoalsPage from './page.js'

function renderPage(status?: string) {
  return GoalsPage({
    searchParams: Promise.resolve(status ? { status } : {}),
  })
}

beforeEach(() => {
  mocks.defaultViewRef = undefined
  mocks.dataProps.length = 0
})

afterEach(cleanup)

describe('GoalsPage status filter', () => {
  it('passes person and Team filters together without changing the status view', async () => {
    render(await GoalsPage({ searchParams: Promise.resolve({
      project: 'prj_1', teamId: 'team_a', ownerUserId: 'usr_1', status: 'active',
    }) }))
    expect(mocks.dataProps[0]).toMatchObject({
      project: 'prj_1', teamId: 'team_a', ownerUserId: 'usr_1', filterStatus: 'active',
    })
  })

  it('defaults to Active when the status param is absent', async () => {
    render(await renderPage())

    expect(mocks.dataProps).toHaveLength(1)
    expect(mocks.dataProps[0].filterStatus).toBe('active')
  })

  it('uses the personal default when status is absent and lets an explicit status win', async () => {
    mocks.defaultViewRef = 'system:completed'
    const view = render(await renderPage())
    expect(mocks.dataProps.at(-1)?.filterStatus).toBe('completed')

    view.rerender(await renderPage('all'))
    expect(mocks.dataProps.at(-1)?.filterStatus).toBe('all')
  })

  it('falls back to Active for an unknown status', async () => {
    render(await renderPage('bogus'))

    expect(mocks.dataProps[0].filterStatus).toBe('active')
  })
})
