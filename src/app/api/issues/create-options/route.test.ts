import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  access: vi.fn(),
  actorMembership: vi.fn(),
  projectsList: vi.fn(),
  workflowStatesList: vi.fn(),
  labelsList: vi.fn(),
  memberLabels: vi.fn(),
  projectTeamsList: vi.fn(),
}))

vi.mock('@/lib/auth/api-permission', () => ({
  requireApiAccess: mocks.access,
}))

vi.mock('@/lib/teams/actor', () => ({
  resolveTeamActorMembershipId: mocks.actorMembership,
}))

vi.mock('@/features/projects/member-labels', () => ({
  loadMemberLabels: mocks.memberLabels,
}))

vi.mock('@/lib/clients/projects', () => ({
  projects: {
    projects: { list: mocks.projectsList },
    workflowStates: { list: mocks.workflowStatesList },
    labels: { list: mocks.labelsList },
    projectTeams: { list: mocks.projectTeamsList },
  },
}))

const { GET } = await import('./route.js')

beforeEach(() => {
  vi.clearAllMocks()
  mocks.access.mockResolvedValue({
    response: null,
    orgId: 'org_1',
    userId: 'user_1',
  })
  mocks.actorMembership.mockResolvedValue('mem_1')
  mocks.projectsList.mockResolvedValue({
    data: { data: [{ id: 'prj_1', name: 'Alpha Project' }] },
    error: null,
  })
  mocks.workflowStatesList.mockResolvedValue({
    data: {
      data: [
        { key: 'todo', name: 'To do', isDefault: true },
        { key: 'done', name: 'Done', isDefault: false },
      ],
    },
    error: null,
  })
  mocks.labelsList.mockResolvedValue({
    data: { data: [{ id: 'lbl_1', name: 'Bug', color: '#ff0000' }] },
    error: null,
  })
  mocks.memberLabels.mockResolvedValue({
    memberOptions: [{ userId: 'user_1', label: 'Alice' }],
    error: null,
  })
  mocks.projectTeamsList.mockResolvedValue({
    data: { data: [] },
    error: null,
  })
})

describe('GET /api/issues/create-options', () => {
  it('returns tenant defaults when no projectId is provided', async () => {
    const response = await GET(new Request('http://localhost/api/issues/create-options'))
    expect(response.status).toBe(200)
    const json = await response.json()

    expect(mocks.workflowStatesList).toHaveBeenCalledWith('org_1', {})
    expect(mocks.projectTeamsList).not.toHaveBeenCalled()
    expect(json.data).toEqual({
      teamId: null,
      projects: [{ id: 'prj_1', name: 'Alpha Project' }],
      states: [
        { key: 'todo', name: 'To do', isDefault: true },
        { key: 'done', name: 'Done', isDefault: false },
      ],
      labels: [
        {
          id: 'lbl_1',
          name: 'Bug',
          color: '#ff0000',
          parentId: null,
          isGroup: false,
        },
      ],
      members: [{ userId: 'user_1', label: 'Alice' }],
    })
  })

  it('resolves lead Team and returns effective states when projectId is provided', async () => {
    mocks.projectTeamsList.mockResolvedValue({
      data: {
        data: [
          {
            id: 'pt_1',
            projectId: 'prj_1',
            teamId: 'team_lead',
            role: 'lead',
          },
          {
            id: 'pt_2',
            projectId: 'prj_1',
            teamId: 'team_contrib',
            role: 'contributor',
          },
        ],
      },
      error: null,
    })
    mocks.workflowStatesList.mockResolvedValue({
      data: {
        data: [
          { key: 'triage', name: 'Triage', isDefault: true },
          { key: 'shipped', name: 'Shipped', isDefault: false },
        ],
      },
      error: null,
    })

    const response = await GET(
      new Request('http://localhost/api/issues/create-options?projectId=prj_1')
    )
    expect(response.status).toBe(200)
    const json = await response.json()

    expect(mocks.projectTeamsList).toHaveBeenCalledWith('org_1', 'prj_1', {
      actorMembershipId: 'mem_1',
    })
    expect(mocks.workflowStatesList).toHaveBeenCalledWith('org_1', {
      teamId: 'team_lead',
    })
    expect(json.data.teamId).toBe('team_lead')
    expect(json.data.states).toEqual([
      { key: 'triage', name: 'Triage', isDefault: true },
      { key: 'shipped', name: 'Shipped', isDefault: false },
    ])
  })

  it('falls back to tenant states when Project has no lead Team', async () => {
    mocks.projectTeamsList.mockResolvedValue({
      data: {
        data: [
          {
            id: 'pt_contrib',
            projectId: 'prj_1',
            teamId: 'team_contrib',
            role: 'contributor',
          },
        ],
      },
      error: null,
    })

    const response = await GET(
      new Request('http://localhost/api/issues/create-options?projectId=prj_1')
    )
    expect(response.status).toBe(200)
    const json = await response.json()

    expect(mocks.workflowStatesList).toHaveBeenCalledWith('org_1', {})
    expect(json.data.teamId).toBeNull()
    expect(json.data.states).toEqual([
      { key: 'todo', name: 'To do', isDefault: true },
      { key: 'done', name: 'Done', isDefault: false },
    ])
  })

  it('supports explicit teamId query param', async () => {
    mocks.workflowStatesList.mockResolvedValue({
      data: {
        data: [{ key: 'custom', name: 'Custom State', isDefault: true }],
      },
      error: null,
    })

    const response = await GET(
      new Request('http://localhost/api/issues/create-options?teamId=team_direct')
    )
    expect(response.status).toBe(200)
    const json = await response.json()

    expect(mocks.workflowStatesList).toHaveBeenCalledWith('org_1', {
      teamId: 'team_direct',
    })
    expect(json.data.teamId).toBe('team_direct')
    expect(json.data.states).toEqual([
      { key: 'custom', name: 'Custom State', isDefault: true },
    ])
  })

  it('surfaces upstream errors as 503', async () => {
    mocks.projectTeamsList.mockResolvedValue({
      data: null,
      error: { code: 'projects/unavailable', message: 'Project teams unavailable' },
    })

    const response = await GET(
      new Request('http://localhost/api/issues/create-options?projectId=prj_err')
    )
    expect(response.status).toBe(503)
    const json = await response.json()
    expect(json.error.message).toBe('Project teams unavailable')
  })
})
