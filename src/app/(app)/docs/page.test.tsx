/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ requireAppAccess: vi.fn() }))
vi.mock('@/lib/auth/require-projects-context', () => ({
  requireAppAccess: mocks.requireAppAccess,
  requireProjectsContext: async () => ({ orgId: 'org_1' }),
}))
vi.mock('@/features/docs/components/docs-hub-data', () => ({
  DocsHubData: () => <p>Hub data marker</p>,
}))

const { default: Page, generateMetadata } = await import('./page')

describe('Docs hub page', () => {
  it('requires the documentation module and renders the Docs heading', async () => {
    render(await Page())
    expect(mocks.requireAppAccess).toHaveBeenCalledWith({
      module: 'documentation',
      permission: 'projects.view',
    })
    expect(
      screen.getByRole('heading', { level: 1, name: 'Docs' })
    ).toBeInTheDocument()
    expect(screen.getByText('Hub data marker')).toBeInTheDocument()
  })

  it('titles the page Docs', async () => {
    expect(await generateMetadata()).toEqual({ title: 'Docs' })
  })
})
