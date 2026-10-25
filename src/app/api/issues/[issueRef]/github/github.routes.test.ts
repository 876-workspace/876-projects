import { beforeEach, describe, expect, it, vi } from 'vitest'
const mocks = vi.hoisted(() => ({
  access: vi.fn(),
  preview: vi.fn(),
  publish: vi.fn(),
  link: vi.fn(),
  retrieve: vi.fn(),
  update: vi.fn(),
  del: vi.fn(),
  refresh: vi.fn(),
}))
vi.mock('@/lib/auth/api-permission', () => ({ requireApiAccess: mocks.access }))
vi.mock('@/lib/clients/projects', () => ({
  projects: { externalWorkItems: mocks },
}))
import { POST as preview } from './preview/route.js'
import { POST as publish } from './publish/route.js'
import { POST as link } from './link/route.js'
import { GET, PATCH, DELETE } from './[externalLinkId]/route.js'
import { POST as refresh } from './[externalLinkId]/refresh/route.js'
const document = {
  type: 'feature',
  title: 'Add exports',
  summary: 'Export invoices.',
}
const context = {
  params: Promise.resolve({ issueRef: 'PROJ-1', externalLinkId: 'extwi_1' }),
}
const request = (body?: unknown) =>
  new Request('https://projects.test/api/issues/PROJ-1/github', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body ?? {}),
  })
beforeEach(() => {
  vi.resetAllMocks()
  mocks.access.mockResolvedValue({
    response: null,
    orgId: 'org1',
    userId: 'human1',
  })
  for (const method of [
    mocks.preview,
    mocks.publish,
    mocks.link,
    mocks.retrieve,
    mocks.update,
    mocks.del,
    mocks.refresh,
  ])
    method.mockResolvedValue({ data: { id: 'extwi_1' }, error: null })
})
describe('GitHub BFF permissions and actor attribution', () => {
  it.each([preview, GET])(
    'uses issue read access for preview and get',
    async (handler) => {
      await handler(request({ document }), context)
      expect(mocks.access).toHaveBeenCalledWith({
        module: 'issues',
        permission: 'issues.view',
      })
    }
  )
  it.each([publish, link, PATCH, DELETE, refresh])(
    'requires issue edit permission before doing any transport',
    async (handler) => {
      mocks.access.mockResolvedValue({
        response: new Response(null, { status: 403 }),
      })
      expect((await handler(request(), context)).status).toBe(403)
      expect(
        Object.values(mocks)
          .filter((value) => value !== mocks.access)
          .some((value) => value.mock.calls.length)
      ).toBe(false)
    }
  )
  it('stamps verified actor on publish rather than trusting supplied identity', async () => {
    await publish(
      request({
        document,
        repositoryId: 'repo1',
        githubType: 'Feature',
        actorUserId: 'spoof',
      }),
      context
    )
    expect(mocks.publish).toHaveBeenCalledWith(
      'org1',
      'PROJ-1',
      expect.objectContaining({ actorUserId: 'human1' })
    )
  })
  it('passes session attribution for local refresh and unlink', async () => {
    await refresh(request(), context)
    await DELETE(request(), context)
    expect(mocks.refresh).toHaveBeenCalledWith(
      'org1',
      'PROJ-1',
      'extwi_1',
      'human1'
    )
    expect(mocks.del).toHaveBeenCalledWith(
      'org1',
      'PROJ-1',
      'extwi_1',
      'human1'
    )
  })
  it('rejects invalid formal content and arbitrary raw body', async () => {
    expect(
      (await publish(request({ body: 'internal execution log' }), context))
        .status
    ).toBe(422)
    expect(mocks.publish).not.toHaveBeenCalled()
  })
  it('returns a stable conflict response for direct GitHub edits', async () => {
    mocks.update.mockResolvedValue({
      data: null,
      error: {
        code: 'projects/github-publication-conflict',
        message: 'Review remote edits.',
      },
    })
    const result = await PATCH(
      request({ document, expectedRemoteBodyHash: 'a'.repeat(64) }),
      context
    )
    expect(result.status).toBe(409)
    expect(await result.json()).toEqual({
      data: null,
      error: {
        message: 'Review remote edits.',
        code: 'projects/github-publication-conflict',
      },
    })
  })
})
