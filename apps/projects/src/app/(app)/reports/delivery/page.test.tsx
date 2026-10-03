import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  access: vi.fn(),
  context: vi.fn(),
  data: vi.fn(),
}))
vi.mock('@/lib/auth/require-projects-context', () => ({
  requireAppAccess: mocks.access,
  requireProjectsContext: mocks.context,
}))
vi.mock('@876/ui/resource-toolbar', () => ({
  ResourceToolbar: ({ title }: { title: string }) => <h1>{title}</h1>,
}))
vi.mock('@/features/delivery/components/report-library-data', () => ({
  ReportLibraryData: (props: { orgId: string }) => {
    mocks.data(props)
    return <div>Delivery evidence</div>
  },
}))
const { default: Page } = await import('./page')
vi.mock('@/features/delivery/components/report-library-filters', () => ({
  ReportLibraryFilters: () => <div>Filters</div>,
}))
const props = {
  searchParams: Promise.resolve({}),
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.access.mockResolvedValue({})
  mocks.context.mockResolvedValue({ orgId: 'org' })
})

describe('Delivery Report route', () => {
  it('checks module and permission before rendering session-scoped data', async () => {
    render(await Page(props))
    expect(mocks.access).toHaveBeenCalledWith({
      module: 'delivery',
      permission: 'delivery.view',
    })
    expect(mocks.data).toHaveBeenCalledWith(
      expect.objectContaining({
        orgId: 'org',
        searchParams: props.searchParams,
      })
    )
    expect(
      screen.getByRole('heading', { name: 'Delivery reports' })
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Reports' })).toHaveAttribute(
      'href',
      '/reports'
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
