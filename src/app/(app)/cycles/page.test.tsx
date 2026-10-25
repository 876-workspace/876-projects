/** @vitest-environment jsdom */

import { render } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  dataProps: [] as Array<{ project?: string; status?: string }>,
}))

vi.mock('next/navigation', () => ({
  usePathname: () => '/cycles',
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}))

vi.mock('@/lib/auth/require-projects-context', () => ({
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
})

describe('CyclesPage status filter', () => {
  it('defaults to Active when the status param is absent', async () => {
    render(await renderPage())

    expect(mocks.dataProps).toHaveLength(1)
    expect(mocks.dataProps[0].status).toBe('active')
  })

  it('sends no status to the list for status=all', async () => {
    render(await renderPage({ status: 'all' }))

    expect(mocks.dataProps).toHaveLength(1)
    expect(mocks.dataProps[0].status).toBeUndefined()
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
