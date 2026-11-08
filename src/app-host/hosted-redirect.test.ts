import { beforeEach, describe, expect, it, vi } from 'vitest'

const { redirect } = vi.hoisted(() => ({ redirect: vi.fn() }))
vi.mock('next/navigation', () => ({ redirect }))
const slots = vi.hoisted(() => ({ pages: [] as unknown[] }))
vi.mock('./hosted-slots', () => ({ hostedSlots: slots }))

import { redirectToHostedPage } from './hosted-redirect'

describe('redirectToHostedPage', () => {
  beforeEach(() => {
    redirect.mockReset()
    slots.pages = []
  })
  it('keeps the legacy route in Community-only builds', () => {
    redirectToHostedPage('/time')
    expect(redirect).not.toHaveBeenCalled()
  })
  it('redirects with the query string when the hosted page declares it', () => {
    slots.pages = [
      {
        module: 'project-finance',
        scope: 'organization',
        title: 'Finance',
        redirects: [
          { from: '/reports/budget-variance', segment: 'budget-variance' },
        ],
        load: async () => ({ default: () => null }),
      },
    ]
    redirectToHostedPage('/reports/budget-variance', {
      searchParams: { from: '2026-01-01', to: ['a', 'b'] },
    })
    expect(redirect).toHaveBeenCalledWith(
      '/x/project-finance/budget-variance?from=2026-01-01&to=a&to=b'
    )
  })
})
