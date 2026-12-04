/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  list: vi.fn(async () => ({
    data: { data: [], has_more: false },
    error: null,
  })),
}))

vi.mock('next/headers', () => ({
  cookies: async () => ({ get: () => undefined }),
}))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn() }),
  usePathname: () => '/initiatives',
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock('@/lib/auth/require-projects-context', () => ({
  requireProjectsContext: async () => ({ orgId: 'org_1', userId: 'user_1' }),
}))
vi.mock('@/lib/teams/actor', () => ({
  resolveTeamActorMembershipId: async () => null,
}))
vi.mock('@/features/projects/member-labels', () => ({
  loadMemberLabels: async () => ({ labels: {} }),
}))
vi.mock('@/lib/clients/projects', () => {
  const list = async () => ({ data: { data: [] } })
  return {
    projects: {
      savedViews: { list },
      labels: { list },
      projects: { list },
      initiatives: { list: mocks.list },
    },
  }
})

import { InitiativesData } from './initiatives-data'

afterEach(() => {
  cleanup()
  mocks.list.mockClear()
})

describe('Initiatives lifecycle query', () => {
  it.each([
    [undefined, 'active', 'Initiatives: Active'],
    ['canceled', 'canceled', 'Initiatives: Canceled'],
    ['all', undefined, 'All initiatives'],
  ])(
    'loads the matching %s status and applies the cursor',
    async (status, apiStatus, title) => {
      render(
        await InitiativesData({
          params: { status, cursor: 'ini_1' },
          canEdit: false,
        })
      )
      expect(mocks.list).toHaveBeenLastCalledWith(
        'org_1',
        expect.objectContaining({ status: apiStatus, startingAfter: 'ini_1' })
      )
      expect(screen.getByRole('heading', { name: title })).toBeVisible()
      expect(
        screen.getByRole('button', { name: 'First page' })
      ).toHaveAttribute(
        'href',
        status ? `/initiatives?status=${status}` : '/initiatives'
      )
    }
  )
})
