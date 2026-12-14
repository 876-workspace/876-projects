import { describe, expect, it, vi } from 'vitest'
import { DELETE, PATCH } from './route.js'

const mocks = vi.hoisted(() => ({
  requireAccess: vi.fn(),
  remove: vi.fn(),
  update: vi.fn(),
}))
vi.mock('@/lib/auth/api-permission', () => ({
  requireApiAccess: mocks.requireAccess,
}))
vi.mock('@/lib/clients/projects', () => ({
  projects: { initiatives: { delete: mocks.remove, update: mocks.update } },
}))

const url = 'https://example.test/api/initiatives/ini_1'
const params = { params: Promise.resolve({ initiativeId: 'ini_1' }) }

describe('Initiative lifecycle routes', () => {
  it('requires project edit access before servicing a deletion', async () => {
    mocks.requireAccess.mockResolvedValueOnce({
      response: new Response(null, { status: 403 }),
    })
    expect(
      (await DELETE(new Request(url, { method: 'DELETE' }), params)).status
    ).toBe(403)
    expect(mocks.requireAccess).toHaveBeenCalledExactlyOnceWith({
      module: 'projects',
      permission: 'projects.edit',
    })
    expect(mocks.remove).not.toHaveBeenCalled()
  })

  it('calls the owning delete resource only for the signed-in organization', async () => {
    mocks.requireAccess.mockResolvedValueOnce({ orgId: 'org_1' })
    const tombstone = {
      object: 'projects.initiative',
      id: 'ini_1',
      deleted: true,
    }
    mocks.remove.mockResolvedValueOnce({ data: tombstone, error: null })
    const response = await DELETE(
      new Request(url, { method: 'DELETE' }),
      params
    )
    expect(await response.json()).toEqual({ data: tombstone, error: null })
    expect(mocks.remove).toHaveBeenCalledExactlyOnceWith('org_1', 'ini_1')
  })

  it('keeps the optimistic revision on the existing archive path', async () => {
    mocks.requireAccess.mockResolvedValueOnce({ orgId: 'org_1' })
    mocks.update.mockResolvedValueOnce({
      data: null,
      error: {
        code: 'projects/initiative-revision-conflict',
        message: 'Stale',
      },
    })
    const response = await PATCH(
      new Request(url, {
        method: 'PATCH',
        body: '{"archived":true,"expectedRevision":3}',
      }),
      params
    )
    expect(response.status).toBe(409)
    expect(mocks.update).toHaveBeenCalledExactlyOnceWith('org_1', 'ini_1', {
      archived: true,
      expectedRevision: 3,
    })
  })
})
