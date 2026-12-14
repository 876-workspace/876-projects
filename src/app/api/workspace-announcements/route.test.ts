import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  create: vi.fn(),
  withdraw: vi.fn(),
  visible: vi.fn(),
}))
vi.mock('@/lib/auth/api-permission', () => ({
  requireApiPermission: mocks.auth,
}))
vi.mock('@/lib/clients/projects', () => ({
  projects: {
    workspaceAnnouncements: {
      create: mocks.create,
      withdraw: mocks.withdraw,
      listVisible: mocks.visible,
    },
  },
}))

import { PATCH, POST } from './route'
import { GET } from './visible/route'

const row = { id: 'wsann_1', message: 'Maintenance' }
const req = (method: string, body: object) =>
  new Request('http://localhost/announcements', {
    method,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })

beforeEach(() => {
  vi.resetAllMocks()
  mocks.auth.mockResolvedValue({ orgId: 'org_1', userId: 'usr_1' })
  mocks.create.mockResolvedValue({ data: row, error: null })
  mocks.withdraw.mockResolvedValue({ data: row, error: null })
  mocks.visible.mockResolvedValue({ data: [row], error: null })
})

describe('Workspace announcement access', () => {
  it('loads visible notices only for the signed-in workspace and does not cache them', async () => {
    const response = await GET()
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('private, no-store')
    expect(mocks.auth).toHaveBeenCalledWith('projects.view')
    expect(mocks.visible).toHaveBeenCalledWith('org_1')
  })

  it('requires settings edit and never forwards an arbitrary tenant or action', async () => {
    mocks.auth.mockResolvedValueOnce({
      response: new Response(null, { status: 403 }),
    })
    expect((await POST(req('POST', row))).status).toBe(403)
    expect(
      (await POST(req('POST', { message: 'Notice', organizationId: 'other' })))
        .status
    ).toBe(422)
    expect(
      (
        await POST(
          req('POST', { message: 'Notice', href: 'javascript:void(0)' })
        )
      ).status
    ).toBe(422)
    expect(mocks.create).not.toHaveBeenCalled()
    const ok = await POST(req('POST', { message: 'Notice' }))
    expect(ok.status).toBe(201)
    expect(mocks.auth).toHaveBeenLastCalledWith('settings.edit')
    expect(mocks.create).toHaveBeenCalledWith(
      'org_1',
      { message: 'Notice', tone: 'info', dismissible: true },
      { actorUserId: 'usr_1' }
    )
    expect((await PATCH(req('PATCH', { id: 'wsann_1' }))).status).toBe(200)
    expect(mocks.withdraw).toHaveBeenCalledWith('org_1', 'wsann_1')
  })
})
