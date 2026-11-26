import { beforeEach, expect, it, vi } from 'vitest'
const mocks = vi.hoisted(() => ({ access: vi.fn(), update: vi.fn() }))
vi.mock('@/lib/auth/api-permission', () => ({ requireApiAccess: mocks.access }))
vi.mock('@/lib/clients/projects', () => ({
  projects: { projects: { update: mocks.update } },
}))
const { PATCH } = await import('./route.js')
beforeEach(() => {
  vi.clearAllMocks()
  mocks.access.mockResolvedValue({ orgId: 'org', userId: 'user' })
})
const context = { params: Promise.resolve({ projectId: 'project' }) }
it('requires project edit access before touching identity', async () => {
  mocks.access.mockResolvedValue({
    response: new Response(null, { status: 403 }),
  })
  expect(
    (await PATCH(new Request('https://app.test', { method: 'PATCH' }), context))
      .status
  ).toBe(403)
  expect(mocks.update).not.toHaveBeenCalled()
})
it('passes a validated manual choice to the owning typed client', async () => {
  mocks.update.mockResolvedValue({ data: { id: 'project' }, error: null })
  const body = { identity: { projectType: 'application', iconKey: 'layers' } }
  expect(
    (
      await PATCH(
        new Request('https://app.test', {
          method: 'PATCH',
          body: JSON.stringify(body),
        }),
        context
      )
    ).status
  ).toBe(200)
  expect(mocks.access).toHaveBeenCalledWith({
    module: 'projects',
    permission: 'projects.edit',
  })
  expect(mocks.update).toHaveBeenCalledWith('org', 'project', body)
})
it('rejects arbitrary image references and unknown choices', async () => {
  const body = {
    identity: {
      projectType: 'application',
      iconKey: 'layers',
      imageAssetId: 'foreign-file',
    },
  }
  expect(
    (
      await PATCH(
        new Request('https://app.test', {
          method: 'PATCH',
          body: JSON.stringify(body),
        }),
        context
      )
    ).status
  ).toBe(422)
  expect(mocks.update).not.toHaveBeenCalled()
})

it('forwards a validated visibility change (organization | private) and rejects invalid values', async () => {
  mocks.update.mockResolvedValue({
    data: { id: 'project', visibility: 'private' },
    error: null,
  })
  const okRes = await PATCH(
    new Request('https://app.test', {
      method: 'PATCH',
      body: JSON.stringify({ visibility: 'private' }),
    }),
    context
  )
  expect(okRes.status).toBe(200)
  expect(mocks.update).toHaveBeenCalledWith('org', 'project', {
    visibility: 'private',
  })

  mocks.update.mockClear()
  const badRes = await PATCH(
    new Request('https://app.test', {
      method: 'PATCH',
      body: JSON.stringify({ visibility: 'secret' }),
    }),
    context
  )
  expect(badRes.status).toBe(422)
  expect(mocks.update).not.toHaveBeenCalled()
})
