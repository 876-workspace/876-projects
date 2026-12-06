import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { disconnectDb, prisma } from '../../db/index.js'
import {
  acknowledgeExecutionRequest,
  cancelExecutionRequest,
  claimExecutionRequest,
  executionBoard,
  finishExecutionRequest,
  moveExecutionRequest,
  postExecutionRequest,
  releaseExecutionRequest,
} from './execution-request.service.js'
import {
  REQUEST_EXPIRY_SECONDS,
  RESERVATION_LEASE_SECONDS,
  RUNNING_LEASE_SECONDS,
} from './execution-request.policy.js'

// Needs a database with the execution request migration applied.
describe.runIf(process.env.PROJECTS_DELIVERY_DB_TESTS === '1')(
  'execution requests on the dispatch item',
  () => {
    const suffix = randomUUID().replaceAll('-', '')
    const tenantId = `prjten_${suffix}`
    const organizationId = `org_${suffix}`
    const t0 = 2_000_000_000
    const capacity = (maxWorkers: number, availableMb = 6000, pressure = 0) => ({
      maxWorkers,
      availableMb,
      pressure,
    })
    let sequence = 0
    const machines: string[] = []

    const newMachine = async (ownerUserId: string | null = null) => {
      const id = `m${++sequence}-${suffix.slice(0, 6)}`
      await prisma.machine.create({
        data: {
          id, tenantId, label: id, ownerUserId, visibility: 'organization',
          lastHeartbeatAt: BigInt(t0),
          createdAt: BigInt(t0), updatedAt: BigInt(t0),
        },
      })
      machines.push(id)
      return id
    }
    const newRun = async () => {
      const id = `run${++sequence}_${suffix}`
      // The foreign keys to issues and projects are not what these tests check.
      await prisma.$transaction([
        prisma.$executeRawUnsafe('SET LOCAL session_replication_role = replica'),
        prisma.$executeRawUnsafe(
          `INSERT INTO projects_runs (id, tenant_id, issue_id, project_id, number, title, targets, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, 'run', '{}', $6, $6)`,
          id, tenantId, `issue_${id}`, `proj_${suffix}`, sequence, t0
        ),
      ])
      return id
    }
    const post = async (
      machineId: string,
      orchestrator: string,
      over: { key?: string; memoryMb?: number; at?: number; routes?: { machineId: string }[] } = {}
    ) => {
      const key = over.key ?? `exec-${++sequence}-${suffix.slice(0, 6)}`
      const result = await postExecutionRequest(
        tenantId,
        {
          key, runId: await newRun(), parentExecutionId: orchestrator,
          briefId: `brief_${key}`, machineId, memoryMb: over.memoryMb ?? 1500,
          after: [], routes: over.routes ?? [], scopePaths: [],
        },
        over.at ?? t0
      )
      expect(result.error).toBeNull()
      return result.data!
    }
    const claim = (
      machineId: string,
      at: number,
      over: { maxWorkers?: number; live?: string[]; availableMb?: number; pressure?: number } = {}
    ) =>
      claimExecutionRequest(
        tenantId,
        machineId,
        {
          capacity: capacity(over.maxWorkers ?? 1, over.availableMb, over.pressure),
          live: (over.live ?? []).map((key) => ({ key, pid: 4242 })),
          holds: [],
        },
        at
      )

    beforeAll(async () => {
      await prisma.tenant.create({
        data: { id: tenantId, organizationId, createdAt: BigInt(t0), updatedAt: BigInt(t0) },
      })
    })
    afterAll(async () => {
      await prisma.runDispatchItem.deleteMany({ where: { tenantId } })
      await prisma.$transaction([
        prisma.$executeRawUnsafe('SET LOCAL session_replication_role = replica'),
        prisma.$executeRawUnsafe('DELETE FROM projects_runs WHERE tenant_id = $1', tenantId),
      ])
      await prisma.tenant.delete({ where: { id: tenantId } })
      await disconnectDb()
    })

    it('gives the last slot to exactly one of two orchestrators claiming at once', async () => {
      const machine = await newMachine()
      const a = await post(machine, 'orch-a')
      const b = await post(machine, 'orch-b', { at: t0 + 1 })
      const rounds = await Promise.all(
        Array.from({ length: 8 }, () => claim(machine, t0 + 5))
      )
      const winners = rounds.flatMap((round) => (round.claimed ? [round.claimed.key] : []))
      expect(winners).toEqual([a.key])
      const rows = await prisma.runDispatchItem.findMany({
        where: { tenantId, machineId: machine },
        orderBy: { createdAt: 'asc' },
      })
      expect(rows.map((row) => [row.taskId, row.state])).toEqual([
        [a.key, 'reserved'],
        [b.key, 'queued'],
      ])
      expect(rows[1]!.reasonCode).toBe('MACHINE_AT_CAPACITY')
      expect(await prisma.runDispatchAttempt.count({ where: { tenantId, itemId: rows[0]!.id } })).toBe(1)
    })

    it('admits many at once up to the slots and never beyond', async () => {
      const machine = await newMachine()
      for (let index = 0; index < 6; index++)
        await post(machine, `orch-${index}`, { at: t0 + index })
      const rounds = await Promise.all(
        Array.from({ length: 12 }, () => claim(machine, t0 + 10, { maxWorkers: 3 }))
      )
      expect(rounds.filter((round) => round.claimed).length).toBe(3)
      expect(
        await prisma.runDispatchItem.count({
          where: { tenantId, machineId: machine, state: 'reserved' },
        })
      ).toBe(3)
    })

    it('admits the oldest request at zero available memory and 90% pressure', async () => {
      const machine = await newMachine()
      const big = await post(machine, 'orch-big', { memoryMb: 9000 })
      const small = await post(machine, 'orch-small', { memoryMb: 800, at: t0 + 1 })
      const round = await claim(machine, t0 + 2, { maxWorkers: 3, availableMb: 0, pressure: 90 })
      expect(round.claimed?.key).toBe(big.key)
      expect(round.waiting.find((r) => r.key === small.key)?.reasonCode).toBe('MACHINE_AT_CAPACITY')
    })

    it('holds a second request of one orchestrator behind its first, then promotes it', async () => {
      const machine = await newMachine()
      const first = await post(machine, 'orch-same')
      const second = await post(machine, 'orch-same', { at: t0 + 1 })
      const round = await claim(machine, t0 + 2, { maxWorkers: 4 })
      expect(round.claimed?.key).toBe(first.key)
      expect(round.waiting.find((r) => r.key === second.key)?.reasonCode).toBe('MACHINE_AT_CAPACITY')
      const next = await claim(machine, t0 + 3, { maxWorkers: 4 })
      expect(next.claimed?.key).toBe(second.key)
    })

    it('frees the slot of an orchestrator that died holding a reservation', async () => {
      const machine = await newMachine()
      const a = await post(machine, 'orch-dead')
      const b = await post(machine, 'orch-live', { at: t0 + 1 })
      const first = await claim(machine, t0 + 5)
      expect(first.claimed?.key).toBe(a.key)
      const leaseA = first.claimed!.leaseId!
      // Before the lease lapses the slot stays held and the other waits.
      const during = await claim(machine, t0 + 5 + RESERVATION_LEASE_SECONDS - 1)
      expect(during.claimed).toBeNull()
      expect(during.waiting.find((r) => r.key === b.key)?.reasonCode).toBe('MACHINE_AT_CAPACITY')
      // After it lapses the machine reports no such process: A goes back in line.
      const lapsedAt = t0 + 5 + RESERVATION_LEASE_SECONDS + 1
      await cancelExecutionRequest(tenantId, a.key, lapsedAt - 1) // the dead orchestrator's cleanup
      const after = await claim(machine, lapsedAt)
      expect(after.claimed?.key).toBe(b.key)
      const attempt = await prisma.runDispatchAttempt.findFirstOrThrow({
        where: { tenantId, leaseId: leaseA },
      })
      expect(attempt.status).toBe('cancelled')
      // The stale holder cannot acknowledge or finish what it no longer holds.
      expect(
        (await acknowledgeExecutionRequest(tenantId, machine, a.key, { leaseId: leaseA, phase: 'running', pid: 1 }, lapsedAt)).acknowledged
      ).toBe(false)
    })

    it('puts a lapsed, never-started reservation back in line with the attempt closed as machine-lost', async () => {
      const machine = await newMachine()
      const a = await post(machine, 'orch-gone')
      const first = await claim(machine, t0 + 5)
      const lapsedAt = t0 + 5 + RESERVATION_LEASE_SECONDS + 1
      const after = await claim(machine, lapsedAt)
      expect(after.claimed?.key).toBe(a.key)
      expect(after.claimed?.leaseId).not.toBe(first.claimed?.leaseId)
      expect(after.claimed?.attemptNumber).toBe(2)
      const attempts = await prisma.runDispatchAttempt.findMany({
        where: { tenantId, executionId: a.key },
        orderBy: { attemptNumber: 'asc' },
      })
      expect(attempts.map((row) => row.status)).toEqual(['machine-lost', 'running'])
    })

    it('keeps a request running after the daemon restarts when its process survived', async () => {
      const machine = await newMachine()
      const a = await post(machine, 'orch-a')
      const claimed = (await claim(machine, t0 + 1)).claimed!
      expect(
        (await acknowledgeExecutionRequest(tenantId, machine, a.key, { leaseId: claimed.leaseId!, phase: 'running', pid: 77, startTime: '123' }, t0 + 2)).acknowledged
      ).toBe(true)
      const silentUntil = t0 + 2 + RUNNING_LEASE_SECONDS + 5
      const board = await executionBoard(tenantId, undefined, silentUntil)
      const shown = board.machines.find((m) => m.machineId === machine)!
      expect(shown.online).toBe(false)
      expect(shown.requests[0]).toMatchObject({ state: 'recovering', reasonCode: 'MACHINE_OFFLINE' })
      // The machine comes back and still sees the process.
      await claim(machine, silentUntil, { live: [a.key] })
      const row = await prisma.runDispatchItem.findFirstOrThrow({ where: { tenantId, taskId: a.key } })
      expect(row.state).toBe('running')
      expect(Number(row.leaseExpiresAt)).toBe(silentUntil + RUNNING_LEASE_SECONDS)
    })

    it('frees the slot when the machine reboots mid-run and reports no process', async () => {
      const machine = await newMachine()
      const a = await post(machine, 'orch-a')
      const b = await post(machine, 'orch-b', { at: t0 + 1 })
      const claimed = (await claim(machine, t0 + 2)).claimed!
      await acknowledgeExecutionRequest(tenantId, machine, a.key, { leaseId: claimed.leaseId!, phase: 'running', pid: 77 }, t0 + 3)
      // While the lease holds, B waits.
      const waiting = await claim(machine, t0 + 4, { live: [a.key] })
      expect(waiting.claimed).toBeNull()
      // After the reboot the daemon reports an empty process list.
      const rebooted = await claim(machine, t0 + 60, { live: [] })
      const row = await prisma.runDispatchItem.findFirstOrThrow({ where: { tenantId, taskId: a.key } })
      expect(row.state).toBe('failed')
      expect(row.reasonDetail).toContain('machine-lost')
      expect(rebooted.claimed?.key).toBe(b.key)
    })

    it('ends a request with its exit class and ignores a second finish', async () => {
      const machine = await newMachine()
      const a = await post(machine, 'orch-a')
      const claimed = (await claim(machine, t0 + 1)).claimed!
      await acknowledgeExecutionRequest(tenantId, machine, a.key, { leaseId: claimed.leaseId!, phase: 'running', pid: 5 }, t0 + 2)
      expect(
        (await finishExecutionRequest(tenantId, machine, a.key, { leaseId: claimed.leaseId, exitClass: 'oom', summary: 'killed by the kernel' }, t0 + 9)).finished
      ).toBe(true)
      const attempt = await prisma.runDispatchAttempt.findFirstOrThrow({ where: { tenantId, executionId: a.key } })
      expect(attempt.status).toBe('oom')
      const row = await prisma.runDispatchItem.findFirstOrThrow({ where: { tenantId, taskId: a.key } })
      expect(row.state).toBe('failed')
      expect(
        (await finishExecutionRequest(tenantId, machine, a.key, { exitClass: 'quota' }, t0 + 10)).finished
      ).toBe(true)
      const again = await prisma.runDispatchAttempt.findFirstOrThrow({ where: { tenantId, executionId: a.key } })
      expect(again.status).toBe('oom')
    })

    it('gives a released reservation back without losing its place', async () => {
      const machine = await newMachine()
      const a = await post(machine, 'orch-a')
      const claimed = (await claim(machine, t0 + 1)).claimed!
      const released = await releaseExecutionRequest(tenantId, machine, a.key, {
        leaseId: claimed.leaseId!, reasonCode: 'MACHINE_AT_CAPACITY', reasonDetail: '1 workers running (limit 1)',
      }, t0 + 2)
      expect(released.released).toBe(true)
      const row = await prisma.runDispatchItem.findFirstOrThrow({ where: { tenantId, taskId: a.key } })
      expect([row.state, row.reasonCode, Number(row.createdAt)]).toEqual(['queued', 'MACHINE_AT_CAPACITY', t0])
      expect((await claim(machine, t0 + 3)).claimed?.key).toBe(a.key)
    })

    it('expires a request nobody claimed within two hours', async () => {
      const machine = await newMachine()
      const a = await post(machine, 'orch-a')
      const round = await claim(machine, t0 + REQUEST_EXPIRY_SECONDS + 1, { maxWorkers: 0 + 1, availableMb: 0 })
      expect(round.claimed).toBeNull()
      const row = await prisma.runDispatchItem.findFirstOrThrow({ where: { tenantId, taskId: a.key } })
      expect(row.state).toBe('expired')
    })

    it('posts idempotently and starts an ended request over', async () => {
      const machine = await newMachine()
      const runId = await newRun()
      const base = {
        key: `idem-${suffix.slice(0, 6)}`, runId, parentExecutionId: 'orch-a', briefId: 'b',
        machineId: machine, memoryMb: 1000, after: [], routes: [], scopePaths: [],
      }
      const first = (await postExecutionRequest(tenantId, base, t0)).data!
      const second = (await postExecutionRequest(tenantId, base, t0 + 30)).data!
      expect(second.id).toBe(first.id)
      expect(second.ageSeconds).toBe(30)
      await cancelExecutionRequest(tenantId, base.key, t0 + 31)
      const third = (await postExecutionRequest(tenantId, base, t0 + 60)).data!
      expect(third).toMatchObject({ id: first.id, state: 'requested' })
    })

    it('moves a waiting request only along its own route list', async () => {
      const home = await newMachine()
      const elsewhere = await newMachine()
      const stranger = await newMachine()
      const a = await post(home, 'orch-a', { routes: [{ machineId: elsewhere }] })
      const refused = await moveExecutionRequest(tenantId, a.key, { machineId: stranger }, t0 + 1)
      expect(refused.error).not.toBeNull()
      const moved = await moveExecutionRequest(tenantId, a.key, { machineId: elsewhere }, t0 + 2)
      expect(moved.data?.machineId).toBe(elsewhere)
      expect((await claim(elsewhere, t0 + 3)).claimed?.key).toBe(a.key)
    })

    it('considers only the requests the machine holds, and reports ones that ended without it', async () => {
      const machine = await newMachine()
      const held = await post(machine, 'orch-held', { at: t0 + 1 })
      const foreign = await post(machine, 'orch-foreign')
      const cancelled = await post(machine, 'orch-cancelled', { at: t0 + 2 })
      await cancelExecutionRequest(tenantId, cancelled.key, t0 + 3)
      const round = await claimExecutionRequest(
        tenantId,
        machine,
        {
          capacity: capacity(2),
          live: [],
          holds: [],
          keys: [held.key, cancelled.key],
        },
        t0 + 4
      )
      // The older request the machine cannot launch never takes the slot.
      expect(round.claimed?.key).toBe(held.key)
      expect(round.ended).toEqual([{ key: cancelled.key, state: 'cancelled' }])
      const row = await prisma.runDispatchItem.findFirstOrThrow({
        where: { tenantId, taskId: foreign.key },
      })
      expect(row.state).toBe('requested')
    })

    it('waits on a hold only the machine knows, without blocking the line', async () => {
      const machine = await newMachine()
      const locked = await post(machine, 'orch-locked')
      const free = await post(machine, 'orch-free', { at: t0 + 1 })
      const round = await claimExecutionRequest(
        tenantId,
        machine,
        {
          capacity: capacity(2),
          live: [],
          holds: [{ key: locked.key, code: 'OPERATION_LOCK_HELD', detail: 'deploy lock held by exe_x' }],
        },
        t0 + 2
      )
      expect(round.claimed?.key).toBe(free.key)
      expect(round.waiting.find((r) => r.key === locked.key)).toMatchObject({
        state: 'blocked',
        reasonCode: 'OPERATION_LOCK_HELD',
      })
    })

    it('shows requests to the owner and redacts private machine details for others', async () => {
      const mine = await newMachine('usr_a')
      await prisma.machine.update({ where: { tenantId_id: { tenantId, id: mine } }, data: { visibility: 'private' } })
      const request = await post(mine, 'orch-a')
      const owner = await executionBoard(tenantId, { userId: 'usr_a' }, t0 + 3)
      expect(owner.machines.find((m) => m.machineId === mine)?.requests.map((r) => r.key)).toContain(request.key)
      const other = await executionBoard(tenantId, { userId: 'usr_b' }, t0 + 3)
      expect(other.machines.find((machine) => machine.machineId === mine)).toMatchObject({
        label: 'Private machine',
        private: true,
        requests: [],
      })
    })
  }
)
