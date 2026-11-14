/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  requireAppAccess: vi.fn(),
  read: vi.fn(),
  canAccess: vi.fn(),
}))
vi.mock('next/navigation', () => ({
  notFound: vi.fn(),
  redirect: vi.fn(),
  useRouter: () => ({ refresh: vi.fn() }),
}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/auth/require-projects-context', () => ({
  requireAppAccess: mocks.requireAppAccess,
  requireProjectsContext: async () => ({ orgId: 'org_1' }),
}))
vi.mock('@/lib/auth/access-context', () => ({ canAccess: mocks.canAccess }))
vi.mock('@/lib/clients/projects', () => ({ projects: { docs: {} } }))
vi.mock('@/features/projects/docs/maintain-page-detail', () => ({
  readMaintainPageDetail: mocks.read,
}))

const { default: Page } = await import('./page')

function detail() {
  return {
    page: { id: 'pg_1', title: 'New page' },
    approval: {
      awaiting: true,
      since: 1_700_000_000,
      approvedBy: null,
      approvedAt: null,
    },
    publication: null,
    sections: [
      {
        id: 'sec_1',
        title: 'Pending section',
        version: 1,
        owner: 'agent',
        generated: null,
      },
    ],
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.requireAppAccess.mockResolvedValue({})
  mocks.canAccess.mockReturnValue(true)
  mocks.read.mockResolvedValue({ data: detail(), error: null })
})
afterEach(cleanup)

describe('Maintain page view', () => {
  it('opens a new page awaiting approval with the note and Approve button', async () => {
    render(
      await Page({
        params: Promise.resolve({
          projectId: 'prj_1',
          key: ['billing', 'new'],
        }),
      })
    )
    expect(mocks.read).toHaveBeenCalledWith({
      orgId: 'org_1',
      projectId: 'prj_1',
      pageKey: 'billing/new',
      canMaintain: true,
    })
    expect(screen.getByText('Pending section')).toBeInTheDocument()
    expect(screen.getByText(/Waiting for approval since/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Approve' })).toBeInTheDocument()
  })
})
