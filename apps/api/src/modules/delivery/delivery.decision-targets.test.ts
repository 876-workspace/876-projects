import { describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ findFirst: vi.fn() }))
vi.mock('../../db/index.js', () => ({
  prisma: { planDocument: { findFirst: mocks.findFirst } },
}))

import { targetExists } from './delivery.repository.js'

describe('Plan document reference targets', () => {
  it('uses tenant-scoped metadata only and stops finding a deleted document', async () => {
    mocks.findFirst.mockImplementation(async ({ where }) =>
      where.tenantId === 'tenant_owner'
        ? {
            id: 'pdoc_1',
            planId: 'plan_1',
            title: 'Research',
            path: 'research/a.md',
          }
        : null
    )
    expect(await targetExists('tenant_owner', 'plan-document', 'pdoc_1')).toBe(
      true
    )
    expect(await targetExists('tenant_other', 'plan-document', 'pdoc_1')).toBe(
      false
    )
    expect(mocks.findFirst).toHaveBeenLastCalledWith({
      where: { tenantId: 'tenant_other', id: 'pdoc_1' },
      select: { id: true, planId: true, title: true, path: true },
    })
    mocks.findFirst.mockResolvedValue(null)
    expect(await targetExists('tenant_owner', 'plan-document', 'pdoc_1')).toBe(
      false
    )
  })
})
