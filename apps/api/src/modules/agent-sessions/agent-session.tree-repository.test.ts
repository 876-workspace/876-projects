import { describe, expect, it, vi } from 'vitest'
import type { Prisma } from '../../db/generated/prisma/client.js'
import { SESSION_LIST_LIMIT } from './agent-session.repository.js'
import { listOutlines } from './agent-session.tree-repository.js'

vi.mock('../../db/index.js', () => ({ prisma: {} }))

describe('listOutlines', () => {
  const read = async (options: Parameters<typeof listOutlines>[2]) => {
    const $queryRaw = vi.fn<(query: Prisma.Sql) => Promise<unknown>>()
    $queryRaw.mockResolvedValue([{ sections: '{"listed":[]}' }])
    const tx = { $queryRaw } as unknown as Prisma.TransactionClient
    expect(await listOutlines(tx, 'tenant', options)).toEqual([])
    expect($queryRaw).toHaveBeenCalledOnce()
    return $queryRaw.mock.calls[0]![0]
  }

  it('never loads more than the cap', async () => {
    const query = await read({})
    expect(query.values).toContain(SESSION_LIST_LIMIT)
    expect(query.sql).not.toContain('finished_at >=')
  })

  it('loads only recent history when windowed, in the given projects', async () => {
    const query = await read({ endedSince: 123n, projectIds: ['project'] })
    expect(query.sql).toContain('finished_at IS NULL OR e.finished_at >= ?')
    expect(query.values).toContain(123n)
    expect(query.values).toContainEqual(['project'])
  })
})
