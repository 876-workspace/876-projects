import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ auth: vi.fn(), set: vi.fn() }))
vi.mock('server-only', () => ({}))
vi.mock('@/lib/auth/api-permission', () => ({ requireApiAccess: mocks.auth }))
vi.mock('@/lib/clients/projects', () => ({
  projects: { preferences: { set: mocks.set } },
}))
import { POST } from './route.js'

const settings = {
  weekStart: '0',
  dateStyle: 'iso',
  locale: 'en-JM',
  hourCycle: '12',
  timeZone: 'America/Jamaica',
  revision: '0',
}

function request(input: Record<string, string> = {}) {
  return new Request('https://projects.example/api/calendar-preferences', {
    method: 'POST',
    body: new URLSearchParams({ ...settings, ...input }),
  })
}

beforeEach(() => {
  vi.resetAllMocks()
  mocks.auth.mockResolvedValue({ orgId: 'org_1', userId: 'usr_1' })
  mocks.set.mockResolvedValue({ data: { revision: 1 }, error: null })
})

describe('save calendar preferences', () => {
  it('requires Calendar access, binds the preference owner, and round-trips expected revision zero', async () => {
    const response = await POST(
      request({ scopeId: 'usr_other', organizationId: 'org_other' })
    )
    expect(response.status).toBe(303)
    expect(response.headers.get('location')).toBe(
      'https://projects.example/settings/calendar?saved=yes'
    )
    expect(mocks.auth).toHaveBeenCalledWith({
      module: 'calendar',
      permission: 'projects.view',
    })
    expect(mocks.set).toHaveBeenCalledWith(
      'org_1',
      'calendar.personalDisplay',
      {
        scopeId: 'usr_1',
        scopeType: 'user',
        expectedRevision: 0,
        value: {
          weekStart: 0,
          dateStyle: 'iso',
          locale: 'en-JM',
          hourCycle: '12',
          timeZone: 'America/Jamaica',
        },
      },
      { actorUserId: 'usr_1' }
    )
  })

  it('does not write for a forbidden session, malformed zone, or invalid revision', async () => {
    mocks.auth.mockResolvedValueOnce({
      response: new Response(null, { status: 403 }),
    })
    expect((await POST(request())).status).toBe(403)
    expect(
      new URL(
        (await POST(request({ timeZone: 'Local/Nowhere' }))).headers.get(
          'location'
        )!
      ).searchParams.has('error')
    ).toBe(true)
    expect(
      new URL(
        (await POST(request({ revision: '-1' }))).headers.get('location')!
      ).searchParams.has('error')
    ).toBe(true)
    expect(mocks.set).not.toHaveBeenCalled()
  })
})
