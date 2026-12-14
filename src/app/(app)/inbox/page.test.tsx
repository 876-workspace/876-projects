/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  defaultViewRef: undefined as string | undefined,
  capturesProps: [] as Array<{ status?: string; canEdit?: boolean }>,
}))

vi.mock('@/lib/personalization/view-preference-store', () => ({
  readPersonalViews: async () => ({
    data: {
      views: {
        'inbox.status': { defaultViewRef: mocks.defaultViewRef ?? null, favoriteViewRefs: [] },
      },
      revision: 1,
    },
    error: null,
  }),
}))

vi.mock('next/navigation', () => ({
  usePathname: () => '/inbox',
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}))

vi.mock('@/lib/auth/require-projects-context', () => ({
  requireProjectsContext: async () => ({ orgId: 'org_1', userId: 'user_1' }),
  requireAppAccess: vi.fn().mockResolvedValue({ permissions: [] }),
}))

vi.mock('@/lib/auth/access-context', () => ({
  canAccess: () => false,
}))

vi.mock('@/features/projects/components/captures-data', () => ({
  CapturesData: (props: { status?: string; canEdit?: boolean }) => {
    mocks.capturesProps.push(props)
    return <div>Captures data</div>
  },
}))

import InboxPage from './page.js'

beforeEach(() => {
  mocks.defaultViewRef = undefined
  mocks.capturesProps.length = 0
})

afterEach(cleanup)

describe('InboxPage status views', () => {
  it('defaults to inbox status and renders the title dropdown header', async () => {
    render(await InboxPage({ searchParams: Promise.resolve({}) }))

    expect(mocks.capturesProps).toHaveLength(1)
    expect(mocks.capturesProps[0].status).toBe('inbox')
    expect(screen.getByRole('heading', { name: 'Inbox' })).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: 'Change inbox view' }))
    expect(screen.getByRole('menuitem', { name: 'Promoted' })).toHaveAttribute(
      'href',
      '/inbox?status=promoted'
    )
    expect(screen.getByRole('menuitem', { name: 'All' })).toHaveAttribute(
      'href',
      '/inbox?status=all'
    )
  })

  it('respects a saved default and lets an explicit status override it', async () => {
    mocks.defaultViewRef = 'system:promoted'
    const view = render(await InboxPage({ searchParams: Promise.resolve({}) }))
    expect(mocks.capturesProps.at(-1)?.status).toBe('promoted')
    expect(
      screen.getByRole('heading', { name: 'Inbox: Promoted' })
    ).toBeVisible()

    view.rerender(
      await InboxPage({ searchParams: Promise.resolve({ status: 'all' }) })
    )
    expect(mocks.capturesProps.at(-1)?.status).toBeUndefined()
    expect(screen.getByRole('heading', { name: 'Inbox: All' })).toBeVisible()
  })
})
