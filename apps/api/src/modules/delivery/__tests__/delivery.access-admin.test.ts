import { beforeEach, expect, it, vi } from 'vitest'
import type { Request, Response } from 'express'

const mocks = vi.hoisted(() => ({
  admin: vi.fn(),
  session: vi.fn(),
  decide: vi.fn(),
}))
vi.mock('../../../platform/workspace-membership.js', () => ({
  isWorkspaceAdmin: mocks.admin,
  isWorkspaceMember: vi.fn(),
}))
vi.mock('../../../http/session-auth.js', async (original) => ({
  ...(await original<typeof import('../../../http/session-auth.js')>()),
  getSessionPrincipal: mocks.session,
  getSessionUserId: () => null,
}))
vi.mock('../delivery.access-service.js', () => ({
  decideAccessRequest: mocks.decide,
}))
const { decideAccessRequest } = await import('../delivery.controller.js')

beforeEach(() => {
  vi.resetAllMocks()
  mocks.session.mockReturnValue({
    userId: 'user',
    organizationId: 'org',
    permissions: ['settings.edit'],
  })
  mocks.decide.mockResolvedValue({ data: { status: 'approved' }, error: null })
})

it('requires a current Core administrator before a user session can approve access', async () => {
  const req = {
    params: { organizationId: 'org', requestId: 'request' },
    body: { parentExecutionId: 'parent', approve: true },
  } as unknown as Request
  const res = {
    locals: {},
    status: vi.fn().mockReturnThis(),
    json: vi.fn(),
  } as unknown as Response
  mocks.admin
    .mockResolvedValueOnce(false)
    .mockResolvedValueOnce(null)
    .mockResolvedValueOnce(true)
  await decideAccessRequest(req, res)
  expect(res.status).toHaveBeenCalledWith(403)
  expect(mocks.decide).not.toHaveBeenCalled()
  await decideAccessRequest(req, res)
  expect(res.status).toHaveBeenCalledWith(503)
  expect(mocks.decide).not.toHaveBeenCalled()
  await decideAccessRequest(req, res)
  expect(mocks.decide).toHaveBeenCalledWith(
    'org',
    'request',
    expect.objectContaining({ parentExecutionId: 'parent', approve: true })
  )
})
