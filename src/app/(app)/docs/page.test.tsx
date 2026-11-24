/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  requireAppAccess: vi.fn(),
  hubProps: vi.fn(),
}))
vi.mock('@/lib/auth/require-projects-context', () => ({
  requireAppAccess: mocks.requireAppAccess,
  requireProjectsContext: async () => ({ orgId: 'org_1' }),
}))
vi.mock('@/lib/auth/access-context', () => ({
  canAccess: (
    access: { permissions?: string[] } | undefined,
    permission: string
  ) => Boolean(access?.permissions?.includes(permission)),
}))
vi.mock('@/features/docs/components/docs-hub-data', () => ({
  DocsHubData: (props: { orgId: string; canMaintain?: boolean }) => {
    mocks.hubProps(props)
    return <p>Hub data marker</p>
  },
}))

const { default: Page, generateMetadata } = await import('./page')

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('Docs hub page', () => {
  it('requires the documentation module, passes canMaintain=false for a reader, and renders the Docs heading', async () => {
    mocks.requireAppAccess.mockResolvedValue({ permissions: ['projects.view'] })
    render(await Page())
    expect(mocks.requireAppAccess).toHaveBeenCalledWith({
      module: 'documentation',
      permission: 'projects.view',
    })
    expect(
      screen.getByRole('heading', { level: 1, name: 'Docs' })
    ).toBeInTheDocument()
    expect(screen.getByText('Hub data marker')).toBeInTheDocument()
    expect(mocks.hubProps).toHaveBeenCalledWith({
      orgId: 'org_1',
      canMaintain: false,
    })
  })

  it('passes canMaintain=true when the caller holds docs.maintain', async () => {
    mocks.requireAppAccess.mockResolvedValue({
      permissions: ['projects.view', 'docs.maintain'],
    })
    render(await Page())
    expect(mocks.hubProps).toHaveBeenCalledWith({
      orgId: 'org_1',
      canMaintain: true,
    })
  })

  it('titles the page Docs', async () => {
    expect(await generateMetadata()).toEqual({ title: 'Docs' })
  })
})
