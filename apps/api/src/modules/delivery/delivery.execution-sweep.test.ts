import { describe, expect, it, vi } from 'vitest'
import type { Prisma } from '../../db/generated/prisma/client.js'
import {
  ORPHAN_SILENCE_SECONDS,
  endClosedRunExecutions,
  endNeverStartedExecutions,
  endOrphanExecutions,
  endSessionDescendants,
} from './delivery.execution-sweep.js'

function tx(
  candidates: string[],
  machines: {
    id?: string
    tenantId: string
    lastHeartbeatAt: bigint
    observedProcesses: unknown
  }[] = [],
  bindings: { executionId: string; machineId: string | null; pid: number | null }[] = []
) {
  const matchingRows = ({ where }: {
    where: { id?: { in: string[] }; NOT?: { id: { in: string[] } } }
  }) =>
    candidates
      .filter((id) => (!where.id || where.id.in.includes(id)) && !where.NOT?.id.in.includes(id))
      .map((id) => ({ id }))
  const findMany = vi.fn().mockImplementation(async (query) => matchingRows(query))
  const update = vi.fn().mockImplementation(async (query) => matchingRows(query))
  const findMachines = vi.fn().mockImplementation(async ({ where }) =>
    machines
      .filter((machine) =>
        machine.tenantId === where.tenantId && machine.lastHeartbeatAt > where.lastHeartbeatAt.gt
      )
      .map(({ id, observedProcesses }) => ({ id: id ?? 'mch_1', observedProcesses }))
  )
  const findBindings = vi.fn().mockImplementation(async ({ where }) => {
    const clauses: { machineId: string; pid: { in: number[] } }[] = where.OR ?? []
    return bindings
      .filter((b) =>
        clauses.some((c) => b.machineId === c.machineId && b.pid !== null && c.pid.in.includes(b.pid))
      )
      .map((b) => ({ executionId: b.executionId }))
  })
  const binding = vi.fn().mockResolvedValue({ count: candidates.length })
  const client = {
    $queryRaw: vi.fn(async () => findMany.mock.results.at(-1)?.value),
    execution: { findMany, updateManyAndReturn: update },
    machine: { findMany: findMachines },
    executionRuntimeBinding: { updateMany: binding, findMany: findBindings },
    runTask: { updateMany: vi.fn(async () => ({ count: 0 })) },
    runTaskAttempt: { updateMany: vi.fn() },
    delegationAccessRequest: { updateMany: vi.fn().mockResolvedValue({ count: 0 }) },
    workHandoffItem: { updateMany: vi.fn().mockResolvedValue({ count: 0 }) },
  } as unknown as Prisma.TransactionClient
  return { client, findMany, findMachines, update, binding, findBindings }
}

describe('execution sweep', () => {
  it('ends open executions of closed runs without writing a report', async () => {
    const { client, findMany, update, binding } = tx(['ghost'])
    const ended = await endClosedRunExecutions(client, 'tenant', 5_000n)
    expect(ended).toEqual(['ghost'])
    const probe = findMany.mock.calls[0]![0] as { where: Record<string, unknown> }
    expect(probe.where).toMatchObject({
      tenantId: 'tenant',
      finishedAt: null,
      sessionOutcome: null,
      status: { in: ['queued', 'running'] },
      run: { status: { in: ['completed', 'canceled', 'failed'] } },
    })
    const write = update.mock.calls[0]![0] as {
      where: Record<string, unknown>
      data: Record<string, unknown>
    }
    // The predicates repeat on the write so a race never ends fresh work.
    expect(write.where).toMatchObject({
      finishedAt: null,
      sessionOutcome: null,
      id: { in: ['ghost'] },
    })
    expect(write.data).toMatchObject({
      status: 'canceled',
      sessionOutcome: 'canceled',
      finishedAt: 5_000n,
    })
    expect(write.data.terminationReason).toMatch(/^auto-ended: /)
    expect(binding).toHaveBeenCalledTimes(1)
  })

  it('does nothing when no execution is open on a closed run', async () => {
    const { client, update } = tx([])
    expect(await endClosedRunExecutions(client, 'tenant', 5_000n)).toEqual([])
    expect(update).not.toHaveBeenCalled()
  })

  it('ends the whole run at close without the background batch limit', async () => {
    const { client, findMany, update } = tx(['worker'])
    expect(await endClosedRunExecutions(client, 'tenant', 5_000n, 'run')).toEqual(['worker'])
    expect(findMany).not.toHaveBeenCalled()
    expect(update).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ runId: 'run' }),
    }))
  })

  it('ends only the open descendants of one session, never its Run (PROJ-261)', async () => {
    const { client, update, findMany } = tx(['child'])
    expect(await endSessionDescendants(client, 'tenant', 5_000n, 'orch')).toEqual(['child'])
    expect(findMany.mock.calls[0]![0]).toMatchObject({
      where: { tenantId: 'tenant', parentExecutionId: { in: ['orch'] } },
    })
    const write = update.mock.calls[0]![0] as { where: Record<string, unknown> }
    expect(write.where).toMatchObject({
      finishedAt: null,
      sessionOutcome: null,
      id: { in: ['child'] },
    })
    expect(write.where).not.toHaveProperty('runId')
  })

  it('ends nothing when the session has no workers', async () => {
    const { client, update } = tx([])
    expect(await endSessionDescendants(client, 'tenant', 5_000n, 'orch')).toEqual([])
    expect(update).not.toHaveBeenCalled()
  })

  it('cancels a day-old queued execution unless a machine still holds it (PROJ-351)', async () => {
    const { client, findMany, update } = tx(['abandoned', 'requested', 'commanded'])
    const requests = vi.fn().mockResolvedValue([{ taskId: 'requested' }])
    const commands = vi.fn().mockResolvedValue([{ executionId: 'commanded' }])
    Object.assign(client, {
      runDispatchItem: { findMany: requests },
      daemonCommand: { findMany: commands },
    })

    const ended = await endNeverStartedExecutions(client, 'tenant', 100_000n)

    expect(ended).toEqual(['abandoned'])
    expect(findMany.mock.calls[0]![0].where).toMatchObject({
      status: 'queued',
      createdAt: { lte: 100_000n - 86_400n },
    })
    expect(update.mock.calls[0]![0].data).toMatchObject({
      status: 'canceled',
      sessionOutcome: 'canceled',
      reportSummary: 'Never started.',
      terminationReason: 'canceled: never started',
    })
  })

  it('ends an execution nothing owns after 15 minutes as lost, with no report', async () => {
    const { client, findMany, update } = tx(['orphan'])
    const ended = await endOrphanExecutions(client, 'tenant', 10_000n)
    expect(ended).toEqual(['orphan'])
    const cutoff = 10_000n - ORPHAN_SILENCE_SECONDS
    expect(ORPHAN_SILENCE_SECONDS).toBe(900n)
    const probe = JSON.stringify(
      (findMany.mock.calls[0]![0] as { where: unknown }).where,
      (_k, v) => (typeof v === 'bigint' ? v.toString() : v)
    )
    expect(probe).toContain(`"lastServerActivityAt":{"lte":"${cutoff}"}`)
    // No binding, or an observed local binding whose heartbeat stopped.
    expect(probe).toContain('"runtimeBinding":null')
    expect(probe).toContain('"provider":"local"')
    // An orchestrator with an open child is never orphaned.
    expect(probe).toContain('"children":{"none"')
    const write = update.mock.calls[0]![0] as { data: Record<string, unknown> }
    expect(write.data.terminationReason).toMatch(/^lost: /)
    expect(write.data).toMatchObject({ status: 'canceled', finishedAt: 10_000n })
  })

  it('rechecks the heartbeat and activity on the write and leaves racing sessions alone', async () => {
    const { client, findMany, update, binding } = tx(['racing'])
    update.mockResolvedValueOnce([])
    expect(await endOrphanExecutions(client, 'tenant', 10_000n)).toEqual([])
    expect(update).toHaveBeenCalledWith(expect.objectContaining({
      where: { ...findMany.mock.calls[0]![0].where, id: { in: ['racing'] } },
    }))
    expect(binding).not.toHaveBeenCalled()
  })

  it('spares only executions named by a fresh machine in the same tenant', async () => {
    const observedProcesses = [{ executionId: 'live' }, { executionId: null }]
    const machine = { tenantId: 'tenant', lastHeartbeatAt: 9_101n, observedProcesses }
    const { client, findMachines } = tx(['live', 'unnamed', 'foreign'], [
      machine,
      { ...machine, tenantId: 'other', observedProcesses: [{ executionId: 'foreign' }] },
    ])

    expect(await endOrphanExecutions(client, 'tenant', 10_000n)).toEqual([
      'unnamed',
      'foreign',
    ])
    expect(findMachines).toHaveBeenCalledWith({
      where: {
        tenantId: 'tenant',
        retiredAt: null,
        lastHeartbeatAt: { gt: 9_100n },
      },
      select: { id: true, observedProcesses: true },
    })

    machine.lastHeartbeatAt = 9_100n
    expect(await endOrphanExecutions(client, 'tenant', 10_000n)).toContain('live')
  })

  it('spares an execution whose bound machineId and pid appear in fresh observedProcesses even without executionId', async () => {
    const machine = {
      id: 'mch_hz',
      tenantId: 'tenant',
      lastHeartbeatAt: 9_500n,
      observedProcesses: [{ pid: 4242, executionId: null }],
    }
    const { client } = tx(
      ['live_by_pid', 'dead_pid'],
      [machine],
      [
        { executionId: 'live_by_pid', machineId: 'mch_hz', pid: 4242 },
        { executionId: 'dead_pid', machineId: 'mch_hz', pid: 9999 },
      ]
    )

    expect(await endOrphanExecutions(client, 'tenant', 10_000n)).toEqual([
      'dead_pid',
    ])
  })

  it('spares a process reported while the sweep acquires execution locks', async () => {
    const { client, findMachines, binding } = tx(['racing'])
    findMachines.mockResolvedValueOnce([]).mockResolvedValueOnce([
      { observedProcesses: [{ executionId: 'racing' }] },
    ])
    expect(await endOrphanExecutions(client, 'tenant', 10_000n)).toEqual([])
    expect(binding).not.toHaveBeenCalled()
  })
})
