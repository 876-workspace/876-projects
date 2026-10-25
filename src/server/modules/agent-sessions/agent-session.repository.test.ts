import { describe, expect, it, vi } from 'vitest'
const updateMany = vi.hoisted(() => vi.fn())
vi.mock('../../db/index.js', () => ({ prisma: { execution: { updateMany } } }))
import { touch } from './agent-session.repository.js'
describe('agent session activity repository', () => {
  it('only touches live session executions owned by the resolved tenant', async () => {
    updateMany.mockResolvedValue({ count: 0 })
    await touch('tenant', 'unknown-or-foreign')
    expect(updateMany).toHaveBeenCalledWith({
      where: {
        tenantId: 'tenant',
        id: 'unknown-or-foreign',
        sessionTitle: { not: null },
        finishedAt: null,
        status: 'running',
      },
      data: { lastServerActivityAt: expect.any(BigInt) },
    })
  })
})
