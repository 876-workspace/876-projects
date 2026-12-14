import { beforeEach, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ requireAccess: vi.fn(), list: vi.fn() }))
vi.mock('@/lib/auth/api-permission', () => ({
  requireApiAccess: mocks.requireAccess,
}))
vi.mock('@/lib/clients/projects', () => ({
  projects: { projects: { list: mocks.list } },
}))

const { GET } = await import('./route.js')

beforeEach(() => vi.resetAllMocks())

it('returns minimal project options from the signed organization', async () => {
  mocks.requireAccess.mockResolvedValue({ response: null, orgId: 'org_signed' })
  mocks.list.mockResolvedValue({
    error: null,
    data: {
      data: [
        { id: 'prj_1', name: 'Studio', description: 'not an option field' },
      ],
    },
  })
  const response = await GET()
  expect(response.status).toBe(200)
  expect(mocks.requireAccess).toHaveBeenCalledWith({
    module: 'time-tracking',
    permission: 'projects.edit',
  })
  expect(mocks.list).toHaveBeenCalledWith('org_signed', { limit: 100 })
  expect(await response.json()).toMatchObject({
    data: [{ id: 'prj_1', name: 'Studio' }],
  })
})

it('does not load project options for a viewer without permission', async () => {
  mocks.requireAccess.mockResolvedValue({
    response: new Response(null, { status: 403 }),
  })
  expect((await GET()).status).toBe(403)
  expect(mocks.list).not.toHaveBeenCalled()
})
