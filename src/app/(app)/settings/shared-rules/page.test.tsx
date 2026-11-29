import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  requireAppAccess: vi.fn(),
  requireProjectsContext: vi.fn(),
  sharedRulesData: vi.fn(),
}))

vi.mock('@/lib/auth/require-projects-context', () => ({
  requireAppAccess: mocks.requireAppAccess,
  requireProjectsContext: mocks.requireProjectsContext,
}))

vi.mock('@/features/guidance/components/shared-rules-data', () => ({
  SharedRulesData: mocks.sharedRulesData,
}))

const { default: SharedRulesPage } = await import('./page.js')

describe('SharedRulesPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.requireAppAccess.mockResolvedValue({
      permissions: ['settings.view', 'settings.edit'],
    })
    mocks.requireProjectsContext.mockResolvedValue({
      orgId: 'org_1',
      userId: 'usr_1',
    })
    mocks.sharedRulesData.mockReturnValue(<div>SharedRulesTableSlot</div>)
  })

  it('renders Shared rules title, intro copy, and authorizes settings.view', async () => {
    const page = await SharedRulesPage()
    render(page)

    expect(mocks.requireAppAccess).toHaveBeenCalledWith({
      module: 'projects',
      permission: 'settings.view',
    })
    expect(
      screen.getByRole('heading', { name: 'Shared rules', level: 1 })
    ).toBeInTheDocument()
    expect(
      screen.getByText(
        'Rules and skills written once and used by the Projects and repositories you choose.'
      )
    ).toBeInTheDocument()
    expect(mocks.sharedRulesData).toHaveBeenCalledWith(
      expect.objectContaining({ orgId: 'org_1', canEdit: true }),
      undefined
    )
  })
})
