import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { mocks, empty } = vi.hoisted(() => ({
  mocks: { teams: vi.fn(), states: vi.fn(), labels: vi.fn() },
  empty: async () => ({ data: { data: [] }, error: null }),
}))

vi.mock('@/lib/auth/require-projects-context', () => ({
  requireProjectsContext: async () => ({ orgId: 'org_1', userId: 'user_1' }),
}))
vi.mock('@/features/projects/member-labels', () => ({
  loadMemberLabels: async () => ({ labels: {}, error: null }),
}))
vi.mock('@/lib/teams/actor', () => ({
  resolveTeamActorMembershipId: async () => 'mem_1',
}))
vi.mock('@/lib/work-structure-data', () => ({
  listProjectGoals: async () => [],
  listProjectTaskLists: async () => [],
}))
vi.mock('@/lib/clients/projects', () => ({
  projects: {
    issues: {
      retrieve: async () => ({
        data: {
          identifier: 'PROJ-1',
          typeKey: 'task',
          teamId: null,
          assigneeUserId: null,
        },
        error: null,
      }),
      list: empty,
    },
    workItemTypes: { list: empty },
    projects: { list: empty },
    customFields: { list: empty },
    labels: { list: mocks.labels },
    cycles: { list: empty },
    teams: { list: mocks.teams },
    workflowStates: { list: mocks.states },
    layouts: { resolve: async () => ({ data: null, error: null }) },
    releases: { list: empty },
  },
}))
vi.mock('./issue-form.js', () => ({
  EditIssueForm: ({
    teams,
    unavailableOptions,
  }: {
    teams: Array<{ id: string }>
    unavailableOptions: string[]
  }) => (
    <div
      data-testid="edit-form"
      data-unavailable={unavailableOptions.join(',')}
    >
      {teams.map((team) => team.id).join(',')}
    </div>
  ),
}))

import { EditIssueData } from './edit-issue-data.js'

beforeEach(() => {
  mocks.teams.mockReset()
  mocks.states.mockReset()
  mocks.teams.mockImplementation(empty)
  mocks.labels.mockImplementation(empty)
  mocks.states.mockResolvedValue({ data: { data: [] }, error: null })
})

describe('Issue editing options', () => {
  it('opens the editor without Teams while the Teams schema is off', async () => {
    mocks.teams.mockResolvedValue({
      data: null,
      error: { code: 'projects/not-found', message: 'Not found.' },
    })

    render(await EditIssueData({ issueRef: 'PROJ-1' }))

    expect(screen.getByTestId('edit-form')).toHaveTextContent('')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('still reports any other Teams failure', async () => {
    mocks.teams.mockResolvedValue({
      data: null,
      error: { code: 'projects/forbidden', message: 'Forbidden.' },
    })

    render(await EditIssueData({ issueRef: 'PROJ-1' }))

    expect(screen.getByRole('alert')).toHaveTextContent('Forbidden.')
    expect(screen.queryByTestId('edit-form')).not.toBeInTheDocument()
  })

  it('opens the editor and names an unavailable optional list', async () => {
    mocks.labels.mockResolvedValue({
      data: null,
      error: { code: 'projects/unavailable', message: 'Labels offline.' },
    })
    render(await EditIssueData({ issueRef: 'PROJ-1' }))
    expect(screen.getByTestId('edit-form')).toHaveAttribute(
      'data-unavailable',
      'Labels'
    )
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('passes the listed Teams to the editor', async () => {
    mocks.teams.mockResolvedValue({
      data: { data: [{ id: 'team_1' }] },
      error: null,
    })

    render(await EditIssueData({ issueRef: 'PROJ-1' }))

    expect(screen.getByTestId('edit-form')).toHaveTextContent('team_1')
    expect(mocks.states).toHaveBeenCalledWith('org_1', { teamId: 'team_1' })
  })
})
