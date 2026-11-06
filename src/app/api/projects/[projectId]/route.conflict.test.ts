import { beforeEach, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ access: vi.fn(), update: vi.fn() }))
vi.mock('@/lib/auth/api-permission', () => ({ requireApiAccess: mocks.access }))
vi.mock('@/lib/clients/projects', () => ({
  projects: { projects: { update: mocks.update } },
}))
const { PATCH } = await import('./route.js')
const context = { params: Promise.resolve({ projectId: 'project' }) }
const patch = (body: unknown) =>
  PATCH(
    new Request('https://app.test', { method: 'PATCH', body: JSON.stringify(body) }),
    context
  )

beforeEach(() => {
  vi.clearAllMocks()
  mocks.access.mockResolvedValue({ orgId: 'org', userId: 'user' })
})

it('forwards expectedRevision with inline property edits', async () => {
  mocks.update.mockResolvedValue({ data: { id: 'project' }, error: null })
  expect((await patch({ name: 'New', expectedRevision: 2 })).status).toBe(200)
  expect(mocks.update).toHaveBeenCalledWith('org', 'project', {
    name: 'New',
    expectedRevision: 2,
  })
})

it('answers 409 with the Projects code on a stale revision', async () => {
  mocks.update.mockResolvedValue({
    data: null,
    error: { code: 'projects/project-revision-conflict', message: 'stale' },
  })
  const response = await patch({ status: 'active', expectedRevision: 1 })
  expect(response.status).toBe(409)
  expect((await response.json()).error.code).toBe('projects/project-revision-conflict')
})

it('rejects a bare health change, which must go through an Update', async () => {
  expect((await patch({ health: 'at-risk' })).status).toBe(422)
  expect(mocks.update).not.toHaveBeenCalled()
})
