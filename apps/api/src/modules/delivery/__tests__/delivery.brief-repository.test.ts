import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  brief: {
    findFirst: vi.fn(),
  },
}))

vi.mock('../../../db/index.js', () => ({
  prisma: {
    brief: mocks.brief,
  },
}))

import { retrieveBriefParentChain } from '../delivery.repository.js'

describe('retrieveBriefParentChain', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('follows parentBriefId upward and returns the ids', async () => {
    mocks.brief.findFirst.mockImplementation(async ({ where }) => {
      if (where.id === 'child') return { parentBriefId: 'parent' }
      if (where.id === 'parent') return { parentBriefId: 'grandparent' }
      if (where.id === 'grandparent') return { parentBriefId: null }
      return null
    })

    const chain = await retrieveBriefParentChain('tenant_1', 'child')
    expect(chain).toEqual(['parent', 'grandparent'])
  })

  it('stops when parentBriefId is null or brief not found', async () => {
    mocks.brief.findFirst.mockResolvedValueOnce({ parentBriefId: null })
    const chain = await retrieveBriefParentChain('tenant_1', 'root')
    expect(chain).toEqual([])
  })

  it('guards against cycles in database', async () => {
    mocks.brief.findFirst.mockImplementation(async ({ where }) => {
      if (where.id === 'a') return { parentBriefId: 'b' }
      if (where.id === 'b') return { parentBriefId: 'a' }
      return null
    })

    const chain = await retrieveBriefParentChain('tenant_1', 'a')
    expect(chain).toEqual(['b', 'a'])
  })

  it('respects maxDepth', async () => {
    mocks.brief.findFirst.mockImplementation(async ({ where }) => {
      return { parentBriefId: `p_${where.id}` }
    })

    const chain = await retrieveBriefParentChain('tenant_1', 'start', 3)
    expect(chain).toHaveLength(3)
  })
})
