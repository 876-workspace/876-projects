/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { issueInListHref } from '@/features/projects/issues/issue-collection'

const mocks = vi.hoisted(() => ({ query: '' }))

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(mocks.query),
  usePathname: () => '/issues/PROJ-7',
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}))

const { RecordStepper } = await import('./record-stepper')

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('an Issue opened from a list', () => {
  it('steps through that list and goes back to it', async () => {
    const href = issueInListHref('PROJ-7', {
      params: new URLSearchParams({ view: 'system:mine', q: 'login' }),
      scope: { project: 'prj_1' },
    })
    mocks.query = href.split('?')[1]!
    const fetch = vi.fn(async () =>
      Response.json({ data: { previous: null, next: 'PROJ-8' } })
    )
    vi.stubGlobal('fetch', fetch)

    render(
      <RecordStepper
        resource="projects.issues"
        recordId="iss_7"
        basePath="/issues"
        listLabel="Issues"
        noun="issue"
      />
    )

    const next = await screen.findByRole('link', { name: 'Next issue' })
    expect(next).toHaveAttribute('href', href.replace('PROJ-7', 'PROJ-8'))
    expect(fetch).toHaveBeenCalledWith(
      '/api/list-views/neighbours?view=system%3Amine&q=login&project=prj_1&resource=projects.issues&anchor=iss_7',
      expect.anything()
    )
    expect(screen.getByRole('link', { name: 'Close issue' })).toHaveAttribute(
      'href',
      '/projects/prj_1/issues?view=system%3Amine&q=login'
    )
  })
})
