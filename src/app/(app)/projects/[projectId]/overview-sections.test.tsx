import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({ refresh: vi.fn(), provenance: vi.fn() }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: m.refresh }),
  usePathname: () => '/projects/prj_1',
  useParams: () => ({ projectId: 'prj_1', goalId: 'goal_1' }),
}))
vi.mock('@/lib/auth/require-projects-context', () => ({
  requireAppAccess: async () => ({
    subject: { userId: 'user_1' },
    permissions: [],
  }),
  requireProjectsContext: async () => ({ orgId: 'org_1', userId: 'user_1' }),
}))
vi.mock('@/lib/auth/access-context', () => ({ canAccess: () => false }))
vi.mock('@/lib/metadata/record-titles', () => ({
  projectMetadata: vi.fn(),
  goalMetadata: vi.fn(),
}))
vi.mock('@/features/projects/components/milestone-provenance', () => ({
  MilestoneProvenance: m.provenance,
}))
vi.mock('./_components/project-detail-data.js', () => ({
  ProjectDetailData: () => <p>Project details still loaded</p>,
}))
vi.mock('../../goals/[goalId]/_components/goal-detail-data.js', () => ({
  GoalDetailData: () => <p>Goal details still loaded</p>,
}))

import { PhoneShellHarness } from '@/test/phone-shell-harness'
import ProjectDetailPage from './page'
import GoalDetailPage from '../../goals/[goalId]/page'

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  m.provenance.mockImplementation(() => {
    throw new Error('provenance unavailable')
  })
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('detail overview section recovery', () => {
  it('keeps Project overview and its back link when provenance throws', async () => {
    render(
      <PhoneShellHarness>
        {await ProjectDetailPage({
          params: Promise.resolve({ projectId: 'prj_1' }),
        })}
      </PhoneShellHarness>
    )
    expect(
      screen.getByRole('link', { name: 'Back to Projects' })
    ).toHaveAttribute('href', '/projects')
    expect(screen.getByText('Project details still loaded')).toBeVisible()
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Project history could not be loaded'
    )
    m.provenance.mockReturnValue(<p>Provenance restored</p>)
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('Provenance restored')).toBeVisible()
    expect(m.refresh).toHaveBeenCalledTimes(1)
  })

  it('keeps Goal overview visible when its provenance fails', async () => {
    render(
      await GoalDetailPage({
        params: Promise.resolve({ goalId: 'goal_1' }),
        searchParams: Promise.resolve({}),
      })
    )
    expect(screen.getByText('Goal details still loaded')).toBeVisible()
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Milestone history could not be loaded'
    )
  })
})
