// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  listData: vi.fn(),
}))

vi.mock('next/navigation', () => ({
  usePathname: () => '/projects/cycles',
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}))

vi.mock('@/lib/platform-org', () => ({
  getPlatformOrganization: vi.fn().mockResolvedValue({
    id: 'org_1',
    name: '876',
    object: 'organization',
  }),
}))

vi.mock('@/features/projects/components/cycles-data', () => ({
  CyclesData: (props: { status?: string }) => {
    mocks.listData(props)
    return <div data-testid="cycles-data" />
  },
}))

import PlatformCyclesPage from './page'

describe('PlatformCyclesPage — status default', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(cleanup)

  it('shows Active Cycles and requests active cycles when no status is given', async () => {
    render(await PlatformCyclesPage({ searchParams: Promise.resolve({}) }))

    expect(
      screen.getByRole('heading', { name: 'Active Cycles' })
    ).toBeInTheDocument()
    expect(mocks.listData).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'active' })
    )
  })

  it('requests every cycle when ?status=all is given', async () => {
    render(
      await PlatformCyclesPage({
        searchParams: Promise.resolve({ status: 'all' }),
      })
    )

    expect(
      screen.getByRole('heading', { name: 'All Cycles' })
    ).toBeInTheDocument()
    expect(mocks.listData).toHaveBeenCalledWith(
      expect.objectContaining({ status: undefined })
    )
  })

  it('passes a recognised status through', async () => {
    render(
      await PlatformCyclesPage({
        searchParams: Promise.resolve({ status: 'completed' }),
      })
    )

    expect(mocks.listData).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'completed' })
    )
  })
})
