import { describe, expect, it, vi } from 'vitest'
import type { Prisma } from '../../db/generated/prisma/client.js'

vi.mock('../../db/index.js', () => ({ prisma: {} }))

import {
  createRepositoryChangeWithPaths,
  replaceRepositoryChangePaths,
} from './software.repository.js'

function fakeTx() {
  return {
    repositoryChange: {
      create: vi.fn(async ({ data }: { data: { id: string } }) => data),
      update: vi.fn(async ({ data }: { data: object }) => data),
    },
    repositoryChangedPath: {
      create: vi.fn(),
      createMany: vi.fn(async () => ({ count: 0 })),
      deleteMany: vi.fn(async () => ({ count: 0 })),
    },
  }
}

const paths = Array.from({ length: 2000 }, (_, i) => ({
  id: `p_${i}`,
  tenantId: 't',
  repositoryId: 'r',
  path: `plans/x/file-${i}.md`,
  oldPath: null,
  status: 'added',
  observedAt: 1n,
}))

describe('repository change paths', () => {
  it('writes the paths of a new change in one statement, not one per path', async () => {
    const tx = fakeTx()
    await createRepositoryChangeWithPaths(
      tx as unknown as Prisma.TransactionClient,
      { id: 'chg_1' } as Prisma.RepositoryChangeUncheckedCreateInput,
      paths
    )
    expect(tx.repositoryChangedPath.create).not.toHaveBeenCalled()
    expect(tx.repositoryChangedPath.createMany).toHaveBeenCalledTimes(1)
    const call = tx.repositoryChangedPath.createMany.mock
      .calls[0] as unknown as [{ data: Array<{ changeId: string }> }]
    expect(call[0].data).toHaveLength(2000)
    expect(call[0].data.every((row) => row.changeId === 'chg_1')).toBe(true)
  })

  it('replaces the paths of an existing change in one statement', async () => {
    const tx = fakeTx()
    await replaceRepositoryChangePaths(
      tx as unknown as Prisma.TransactionClient,
      'chg_1',
      { observedAt: 2n, truncated: false },
      paths
    )
    expect(tx.repositoryChangedPath.deleteMany).toHaveBeenCalledTimes(1)
    expect(tx.repositoryChangedPath.create).not.toHaveBeenCalled()
    expect(tx.repositoryChangedPath.createMany).toHaveBeenCalledTimes(1)
  })

  it('skips the insert for a change without paths', async () => {
    const tx = fakeTx()
    await createRepositoryChangeWithPaths(
      tx as unknown as Prisma.TransactionClient,
      { id: 'chg_2' } as Prisma.RepositoryChangeUncheckedCreateInput,
      []
    )
    expect(tx.repositoryChangedPath.createMany).not.toHaveBeenCalled()
  })
})
