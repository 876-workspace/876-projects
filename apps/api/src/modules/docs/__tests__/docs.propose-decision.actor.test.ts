import type { Request, Response } from 'express'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ propose: vi.fn() }))

vi.mock('../docs.undecided.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../docs.undecided.js')>()),
  proposeDecision: mocks.propose,
}))

const { proposeDecision } = await import('../docs.controller.js')

function call(
  headers: Record<string, string>,
  locals: Record<string, unknown>
) {
  const req = {
    params: { organizationId: 'org_1', projectId: 'prj_1', itemId: 'item_1' },
    header: (name: string) => headers[name],
  } as unknown as Request
  const res = {
    locals,
    status: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
  } as unknown as Response
  return proposeDecision(req, res)
}

describe('proposeDecision actor', () => {
  beforeEach(() => {
    mocks.propose.mockReset()
    mocks.propose.mockResolvedValue({
      data: { id: 'dec_1' },
      error: null,
      created: true,
    })
  })

  it('ignores a forged x-actor-user-id header', async () => {
    await call({ 'x-actor-user-id': 'usr_forged' }, {})
    const caller = mocks.propose.mock.calls[0]?.[3]
    expect(caller.actorUserId).toBeNull()
    expect(caller.verifiedPersonId).toBeNull()
  })

  it('uses the verified session person', async () => {
    await call(
      { 'x-actor-user-id': 'usr_forged' },
      { session: { userId: 'usr_real' } }
    )
    const caller = mocks.propose.mock.calls[0]?.[3]
    expect(caller.actorUserId).toBe('usr_real')
    expect(caller.verifiedPersonId).toBe('usr_real')
  })
})
