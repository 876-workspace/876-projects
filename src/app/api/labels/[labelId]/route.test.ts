import { describe, expect, it, vi } from 'vitest'
import type { NextRequest } from 'next/server'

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
  projects: { labels: { delete: mocks.remove, update: mocks.update } },
}))

const route = { params: Promise.resolve({ labelId: 'lbl_1' }) }
const request = (method: 'DELETE' | 'PATCH', body?: object): NextRequest => {
  const url = new URL('https://example.test/api/labels/lbl_1')
  return Object.assign(
    new Request(url, {
      method,
      ...(body ? { body: JSON.stringify(body) } : {}),
    }),
    { nextUrl: url }
  ) as unknown as NextRequest
}

describe('label detail mutation routes', () => {
  it('requires labels.delete and makes no SDK call when denied', async () => {
    mocks.requireAccess.mockResolvedValue({
      response: new Response(null, { status: 403 }),
    })
    const response = await DELETE(request('DELETE'), route)
    expect(response.status).toBe(403)
    expect(mocks.requireAccess).toHaveBeenCalledExactlyOnceWith({
      module: 'issues',
      permission: 'labels.delete',
    })
    expect(mocks.remove).not.toHaveBeenCalled()
  })

  it('deletes from the authenticated organization and returns the SDK tombstone', async () => {
    const tombstone = { object: 'projects.label', id: 'lbl_1', deleted: true }
    mocks.requireAccess.mockResolvedValue({ orgId: 'org_1' })
    mocks.remove.mockResolvedValue({ data: tombstone, error: null })
    const result = await DELETE(request('DELETE'), route)
    expect(mocks.remove).toHaveBeenCalledExactlyOnceWith('org_1', 'lbl_1')
    expect(await result.json()).toMatchObject({ data: tombstone, error: null })
  })

  it('preserves an organization-safe not-found response', async () => {
    mocks.requireAccess.mockResolvedValue({ orgId: 'org_1' })
    mocks.remove.mockResolvedValue({
      data: null,
      error: { code: 'projects/label-not-found', message: 'Label not found.' },
    })
    const response = await DELETE(request('DELETE'), route)
    expect(response.status).toBe(404)
    expect(await response.json()).toMatchObject({
      error: { code: 'projects/label-not-found' },
    })
  })

  it('sends label color, clear-description, and group edits to the existing scoped PATCH', async () => {
    const patch = { color: '#444444', description: null, parentId: 'grp_1' }
    mocks.requireAccess.mockResolvedValue({ orgId: 'org_1' })
    mocks.update.mockResolvedValue({
      data: { id: 'lbl_1', ...patch },
      error: null,
    })
    expect((await PATCH(request('PATCH', patch), route)).status).toBe(200)
    expect(mocks.update).toHaveBeenCalledExactlyOnceWith(
      'org_1',
      'lbl_1',
      patch,
      { resolve: undefined }
    )
  })
})
