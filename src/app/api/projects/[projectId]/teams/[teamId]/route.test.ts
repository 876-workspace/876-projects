import { beforeEach, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ access: vi.fn(), remove: vi.fn() }))
vi.mock('@/lib/auth/api-permission', () => ({ requireApiAccess: mocks.access }))
vi.mock('@/lib/teams/actor', () => ({
  resolveTeamActorMembershipId: vi.fn(async () => 'mem_1'),
}))
vi.mock('@/lib/clients/projects', () => ({
  projects: { projectTeams: { remove: mocks.remove } },
}))
const { DELETE } = await import('./route.js')

beforeEach(() => {
  vi.clearAllMocks()
  mocks.access.mockResolvedValue({ orgId: 'org', userId: 'user' })
})

it('answers 409 with the open Issue count and what to do', async () => {
  mocks.remove.mockResolvedValue({
    data: null,
    error: {
      code: 'projects/project-team-has-open-issues',
      message: 'x',
      details: { openIssueCount: 4 },
    },
  })
  const response = await DELETE(new Request('https://app.test'), {
    params: Promise.resolve({ projectId: 'p', teamId: 't' }),
  })
  expect(response.status).toBe(409)
  const body = await response.json()
  expect(body.error.code).toBe('projects/project-team-has-open-issues')
  expect(body.error.message).toContain('4 open Issues')
  expect(body.error.message).toContain('Move them to another Team or close them')
})
