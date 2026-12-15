import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ auth: vi.fn(), set: vi.fn() }))
vi.mock('server-only', () => ({}))
vi.mock('@/lib/auth/api-permission', () => ({ requireApiAccess: mocks.auth }))
vi.mock('@/lib/clients/projects', () => ({
  projects: { preferences: { set: mocks.set } },
}))
import { POST } from './route.js'

beforeEach(() => {
  vi.resetAllMocks()
  mocks.auth.mockResolvedValue({ orgId: 'org_1', userId: 'usr_1' })
  mocks.set.mockResolvedValue({ data: { revision: 4 }, error: null })
})
function request(overrides = {}) {
  return new Request('https://projects.example/api/interaction-preferences', {
    method: 'POST',
    body: new URLSearchParams({
      shortcuts: 'off',
      usageRing: 'off',
      commentSend: 'modifier',
      commentLinks: 'underlined',
      commentCaret: 'emphasized',
      revision: '3',
      ...overrides,
    }),
  })
}

describe('Keyboard and comment personal preferences', () => {
  it('stores only valid preferences for the authenticated user and workspace', async () => {
    expect((await POST(request({ userId: 'someone_else' }))).status).toBe(303)
    expect(mocks.set).toHaveBeenCalledWith(
      'org_1',
      'interaction.personalControls',
      {
        scopeId: 'usr_1',
        scopeType: 'user',
        expectedRevision: 3,
        value: {
          shortcuts: false,
          usageRing: false,
          commentSend: 'modifier',
          commentLinks: 'underlined',
          commentCaret: 'emphasized',
        },
      },
      { actorUserId: 'usr_1' }
    )
  })

  it('does not write after auth denial or invalid input', async () => {
    mocks.auth.mockResolvedValueOnce({
      response: new Response(null, { status: 403 }),
    })
    expect((await POST(request())).status).toBe(403)
    expect(
      new URL(
        (await POST(request({ commentSend: 'auto' }))).headers.get('location')!
      ).searchParams.has('error')
    ).toBe(true)
    expect(mocks.set).not.toHaveBeenCalled()
  })
})
