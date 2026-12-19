import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { PhoneShellHarness } from '@/test/phone-shell-harness'

vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  usePathname: () => '/',
}))

const mocks = vi.hoisted(() => ({
  access: vi.fn(),
  context: vi.fn(),
  data: vi.fn(),
}))
vi.mock('@/lib/auth/require-projects-context', () => ({
  requireAppAccess: mocks.access,
  requireProjectsContext: mocks.context,
}))
vi.mock('@/features/delivery/components/run-detail-data', () => ({
  RunDetailData: (props: { orgId: string }) => {
    mocks.data(props)
    return <div>Delivery evidence</div>
  },
}))
const { default: Page } = await import('./page.js')
const props = {
  params: Promise.resolve({ runId: 'run' }),
  searchParams: Promise.resolve({}),
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.access.mockResolvedValue({})
  mocks.context.mockResolvedValue({ orgId: 'org', userId: 'user' })
})

describe('Delivery Run route', () => {
  it('checks module and permission before rendering session-scoped data', async () => {
    render(<PhoneShellHarness>{await Page(props)}</PhoneShellHarness>)
    expect(mocks.access).toHaveBeenCalledWith({
      module: 'delivery',
      permission: 'delivery.view',
    })
    expect(mocks.data).toHaveBeenCalledWith(
      expect.objectContaining({
        orgId: 'org',
        params: props.params,
      })
    )
    expect(screen.getByRole('link', { name: 'Back to Runs' })).toHaveAttribute(
      'href',
      '/runs'
    )
  })
  it('does not resolve data after access is denied', async () => {
    const redirect = new Error('Test redirect sentinel')
    mocks.access.mockRejectedValue(redirect)
    await expect(Page(props)).rejects.toBe(redirect)
    expect(mocks.context).not.toHaveBeenCalled()
    expect(mocks.data).not.toHaveBeenCalled()
  })
})
