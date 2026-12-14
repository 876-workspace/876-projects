/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  defaultViewRef: undefined as string | undefined,
  dataProps: [] as Array<{ project?: string; status?: string }>,
}))

vi.mock('@/lib/personalization/view-preference-store', () => ({
  readPersonalViews: async () => ({
    data: {
      views: {
        'cycles.status': { defaultViewRef: mocks.defaultViewRef ?? null, favoriteViewRefs: [] },
      },
      revision: 1,
    },
    error: null,
  }),
}))

vi.mock('next/navigation', () => ({
  usePathname: () => '/cycles',
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}))

vi.mock('@/lib/auth/require-projects-context', () => ({
  requireProjectsContext: async () => ({ orgId: 'org_1', userId: 'user_1' }),
  requireAppAccess: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('@/features/projects/components/cycle-list-data', () => ({
  CycleListData: (props: { project?: string; status?: string }) => {
    mocks.dataProps.push(props)
    return <div>Cycles data</div>
  },
}))

import CyclesPage from './page.js'

function renderPage(searchParams: { project?: string; status?: string } = {}) {
  return CyclesPage({ searchParams: Promise.resolve(searchParams) })
}

beforeEach(() => {
  mocks.dataProps.length = 0
  mocks.defaultViewRef = undefined
})

afterEach(cleanup)

describe('CyclesPage status filter', () => {
  it('defaults to Active when the status param is absent and renders the status dropdown header', async () => {
    render(await renderPage())

    expect(mocks.dataProps).toHaveLength(1)
    expect(mocks.dataProps[0].status).toBe('active')
    expect(screen.getByRole('heading', { name: 'Active cycles' })).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: 'Change cycles view' }))
    expect(
      screen.getByRole('menuitem', { name: 'All cycles' })
    ).toHaveAttribute('href', '/cycles?status=all')
  })

  it('sends no status to the list for status=all', async () => {
    render(await renderPage({ status: 'all' }))

    expect(mocks.dataProps).toHaveLength(1)
    expect(mocks.dataProps[0].status).toBeUndefined()
    expect(screen.getByRole('heading', { name: 'All cycles' })).toBeVisible()
  })

  it('uses the personal default only when status is absent and lets explicit status win', async () => {
    mocks.defaultViewRef = 'system:completed'
    const view = render(await renderPage())
    expect(mocks.dataProps.at(-1)?.status).toBe('completed')
    expect(
      screen.getByRole('heading', { name: 'Completed cycles' })
    ).toBeVisible()

    view.rerender(await renderPage({ status: 'upcoming' }))
    expect(mocks.dataProps.at(-1)?.status).toBe('upcoming')
    expect(
      screen.getByRole('heading', { name: 'Upcoming cycles' })
    ).toBeVisible()
  })

  it('keeps a chosen cycle status', async () => {
    render(await renderPage({ status: 'completed' }))

    expect(mocks.dataProps[0].status).toBe('completed')
  })

  it('falls back to Active for an unknown status', async () => {
    render(await renderPage({ status: 'bogus' }))

    expect(mocks.dataProps[0].status).toBe('active')
  })
})
