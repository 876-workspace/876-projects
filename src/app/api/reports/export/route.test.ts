import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))

const mocks = vi.hoisted(() => ({
  access: vi.fn(),
  actor: vi.fn(),
  csv: vi.fn(),
}))

vi.mock('@/lib/auth/api-permission', () => ({
  requireApiAccess: mocks.access,
}))
vi.mock('@/lib/teams/actor', () => ({
  resolveTeamActorMembershipId: mocks.actor,
}))
vi.mock('@/lib/clients/projects', () => ({
  projects: { reports: { export: mocks.csv } },
}))

const { GET } = await import('./route.js')

const get = (search: string) =>
  GET(new Request(`http://localhost/api/reports/export${search}`))

beforeEach(() => {
  vi.clearAllMocks()
  mocks.access.mockResolvedValue({
    response: null,
    orgId: 'org_1',
    userId: 'usr_1',
  })
  mocks.actor.mockResolvedValue('mem_1')
  mocks.csv.mockResolvedValue({ data: 'Issue\r\n', error: null })
})

describe('GET /api/reports/export', () => {
  it("requires the definition's modules and permission, then streams the CSV", async () => {
    const response = await get(
      '?key=issue-details&scope=organization&columns=identifier'
    )

    expect(mocks.access).toHaveBeenCalledWith({
      module: ['reports', 'issues'],
      permission: 'issues.view',
    })
    expect(mocks.csv).toHaveBeenCalledWith(
      'org_1',
      {
        key: 'issue-details',
        scope: { type: 'organization' },
        columns: ['identifier'],
      },
      { actorMembershipId: 'mem_1' }
    )
    expect(response.headers.get('content-disposition')).toContain(
      'issue-details.csv'
    )
    expect(await response.text()).toBe('Issue\r\n')
  })

  it('refuses a query that is not valid', async () => {
    const response = await get('?key=nope&scope=organization')

    expect(response.status).toBe(422)
    expect(mocks.csv).not.toHaveBeenCalled()
  })

  it("refuses another person's user scope", async () => {
    const response = await get('?key=issue-details&scope=user&scopeId=usr_2')

    expect(response.status).toBe(403)
    expect(mocks.csv).not.toHaveBeenCalled()
  })

  it('answers with the access response', async () => {
    mocks.access.mockResolvedValue({
      response: new Response(null, { status: 403 }),
    })
    const response = await get('?key=issue-details&scope=organization')

    expect(response.status).toBe(403)
    expect(mocks.csv).not.toHaveBeenCalled()
  })
})
