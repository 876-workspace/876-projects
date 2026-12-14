import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  guard: vi.fn(), create: vi.fn(), retrieve: vi.fn(), update: vi.fn(), remove: vi.fn(),
}))
vi.mock('@/lib/auth/api-permission', () => ({ requireApiAccess: mocks.guard }))
vi.mock('@/lib/clients/projects', () => ({
  projects: { savedViews: {
    create: mocks.create, retrieve: mocks.retrieve, update: mocks.update, delete: mocks.remove,
  } },
}))

import { DELETE, PATCH, POST } from './route'

const params = { params: Promise.resolve({ projectId: 'prj_1' }) }
const filters = { v: 1, status: 'completed', kind: 'exploration' }
const view = {
  id: 'sv1', subjectType: 'plan', scopeType: 'project', scopeId: 'prj_1',
  ownerUserId: 'usr_1', visibility: 'personal',
}
function req(method: string, body: unknown) {
  return new Request('http://localhost/api/plan-views', {
    method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  })
}
beforeEach(() => {
  vi.resetAllMocks()
  mocks.guard.mockResolvedValue({ orgId: 'org_1', userId: 'usr_1' })
  mocks.retrieve.mockResolvedValue({ data: view, error: null })
  mocks.create.mockResolvedValue({ data: view, error: null })
  mocks.update.mockResolvedValue({ data: view, error: null })
  mocks.remove.mockResolvedValue({ data: { id: view.id, deleted: true }, error: null })
})

describe('Personal Project Plans views', () => {
  it('uses the authorized organization and Project path for creation', async () => {
    const response = await POST(req('POST', { name: 'Archived research', filters }), params)
    expect(response.status).toBe(201)
    expect(mocks.guard).toHaveBeenCalledWith({ module: 'delivery', permission: 'projects.view' })
    expect(mocks.create).toHaveBeenCalledWith('org_1', {
      name: 'Archived research', filters, visibility: 'personal',
      subjectType: 'plan', scopeType: 'project', scopeId: 'prj_1',
    }, { actorUserId: 'usr_1' })
  })

  it('rejects injected scope, unsupported filter values and missing entitlement', async () => {
    expect((await POST(req('POST', { name: 'View', filters, scopeId: 'prj_2' }), params)).status).toBe(422)
    expect((await POST(req('POST', { name: 'View', filters: { ...filters, accountId: 'bad' } }), params)).status).toBe(422)
    mocks.guard.mockResolvedValueOnce({ response: new Response(null, { status: 403 }) })
    expect((await POST(req('POST', { name: 'View', filters }), params)).status).toBe(403)
    expect(mocks.create).not.toHaveBeenCalled()
  })

  it('rejects edits or deletion when the view belongs to another Project, viewer, or subject type', async () => {
    for (const override of [{ scopeId: 'prj_2' }, { ownerUserId: 'usr_2' }, { subjectType: 'issue' }]) {
      mocks.retrieve.mockResolvedValue({ data: { ...view, ...override }, error: null })
      expect((await PATCH(req('PATCH', { id: view.id, name: 'View', filters }), params)).status).toBe(404)
      expect((await DELETE(req('DELETE', { id: view.id }), params)).status).toBe(404)
    }
    expect(mocks.update).not.toHaveBeenCalled()
    expect(mocks.remove).not.toHaveBeenCalled()
  })

  it('can update and remove a personal view after exact scope validation', async () => {
    expect((await PATCH(req('PATCH', { id: view.id, name: 'View', filters }), params)).status).toBe(200)
    expect((await DELETE(req('DELETE', { id: view.id }), params)).status).toBe(200)
    expect(mocks.update).toHaveBeenCalledWith('org_1', view.id, { name: 'View', filters }, { actorUserId: 'usr_1' })
    expect(mocks.remove).toHaveBeenCalledWith('org_1', view.id, { actorUserId: 'usr_1' })
  })
})
