import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AcquireOperationLock, OperationLockLease } from '@876/projects/agent-daemon'

const { prismaRef } = vi.hoisted(() => ({ prismaRef: { current: {
  $queryRaw: vi.fn(), $executeRaw: vi.fn(),
} } }))
vi.mock('../../db/index.js', () => ({ get prisma() { return prismaRef.current } }))
import { acquire, renew, release, list } from './delivery.locks-repository.js'

const input: AcquireOperationLock = { scope: 'deploy:projects', holderExecutionId: 'exec_orchestrator', machineId: 'main', ttlSeconds: 90 }
beforeEach(() => { vi.clearAllMocks() })

describe('operation lock repository atomicity contract', () => {
  it('issues one conditional upsert and no read-before-write on a racing scope', async () => {
    let held = false
    prismaRef.current.$queryRaw.mockImplementation(async (sql: TemplateStringsArray) => {
      const query = sql.join('?')
      expect(query).toContain('ON CONFLICT (tenant_id, scope) DO UPDATE')
      expect(query).toContain('fencing_token = projects_operation_locks.fencing_token + 1')
      expect(query).toContain('WHERE projects_operation_locks.expires_at <=')
      expect(query).toContain('statement_timestamp()')
      if (held) return []
      held = true
      return [{ ...input, fencingToken: 1n, expiresAt: 1800000090n }]
    })
    const results = await Promise.all([acquire('tenant_one', input), acquire('tenant_one', { ...input, machineId: 'agents' })])
    expect(results.filter(Boolean)).toHaveLength(1)
    expect(prismaRef.current.$queryRaw).toHaveBeenCalledTimes(2)
    expect(prismaRef.current.$queryRaw.mock.calls[0]!.slice(1)).toEqual(['tenant_one', input.scope, input.holderExecutionId, 'main', 90])
  })
  it('guards renewal and release by tenant, holder, machine, token and unexpired lease', async () => {
    prismaRef.current.$queryRaw.mockResolvedValue([])
    prismaRef.current.$executeRaw.mockResolvedValue(0)
    const lease: OperationLockLease = { ...input, fencingToken: '7' }
    expect(await renew('tenant_one', lease)).toBeNull()
    expect(await release('tenant_one', lease)).toBe(false)
    for (const call of [prismaRef.current.$queryRaw.mock.calls[0]!, prismaRef.current.$executeRaw.mock.calls[0]!]) {
      const query = (call[0] as TemplateStringsArray).join('?')
      for (const predicate of ['tenant_id =', 'scope =', 'holder_execution_id =', '"machineId" =', 'fencing_token =', 'expires_at >'])
        expect(query).toContain(predicate)
      expect(call).toContain(7n)
    }
    expect((prismaRef.current.$executeRaw.mock.calls[0]![0] as TemplateStringsArray).join('?')).toContain('SET expires_at = 0')
  })
  it('lists a bounded active tenant scope', async () => {
    prismaRef.current.$queryRaw.mockResolvedValue([])
    expect(await list('tenant_two')).toEqual([])
    const call = prismaRef.current.$queryRaw.mock.calls[0]!
    const { sql: query, values } = call[0] as { sql: string; values: unknown[] }
    expect(values).toEqual(['tenant_two', 'release:repo:'])
    expect(query).toContain('expires_at >')
    expect(query).toContain('starts_with(scope, ?) = false')
    expect(query).toContain('LIMIT 200')
  })
})
