import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { RecordUsageInput } from '@876/projects'
import { Prisma } from '../../db/generated/prisma/client.js'
import { disconnectDb, prisma } from '../../db/index.js'
import { withDatabaseQueryCount } from '../../db/query-count.js'
import { listNativeOnMachine } from '../agent-sessions/agent-session.machine-reads.js'
import {
  createUsageOrganization,
  usageReading as reading,
} from './__tests__/usage.fixture.js'
import { recordClientUsage, recordUsage } from './delivery.usage-records.js'
import { selectObservations } from './delivery.usage-selection.js'

it('counts old requests until a transcript covers the same session and execution', () => {
  const old = {
    executionId: 'first',
    requestKey: 'legacy:history-scan:codex:session-a:1',
    nativeSessionId: null,
    source: 'transcript',
  }
  const current = {
    executionId: 'first',
    requestKey: 'codex:response',
    nativeSessionId: 'session-a',
    source: 'transcript',
  }
  expect(selectObservations([old])).toEqual([old])
  expect(selectObservations([old, current])).toEqual([current])
  for (const other of [
    { ...current, nativeSessionId: 'session' },
    { ...current, executionId: 'second' },
    { ...current, source: 'telemetry' },
    { ...current, requestKey: 'legacy:history-scan:codex:session-a:2' },
  ]) {
    expect(selectObservations([old, other])).toEqual([old, other])
  }
})

describe.runIf(process.env.PROJECTS_DELIVERY_DB_TESTS === '1')(
  'usage records in Postgres',
  () => {
    let org: Awaited<ReturnType<typeof createUsageOrganization>>
    beforeAll(async () => {
      org = await createUsageOrganization()
    })
    afterAll(async () => {
      await org.remove()
      await disconnectDb()
    })

    async function send(
      executionId: string,
      body: RecordUsageInput,
      canWriteProject?: (projectId: string) => Promise<boolean>
    ) {
      const result = await recordUsage(org.organizationId, executionId, body, {
        canWriteProject,
      })
      if (result.error) throw new Error(result.error.code)
      return result.data
    }

    const records = (executionId: string) =>
      prisma.usageObservation.findMany({
        where: { tenantId: org.tenantId, executionId },
        orderBy: { requestKey: 'asc' },
      })
    const totals = async (executionId: string) => {
      const usage = await prisma.executionUsage.findUniqueOrThrow({
        where: {
          tenantId_executionId: { tenantId: org.tenantId, executionId },
        },
      })
      return {
        ...usage,
        inputTokens:
          usage.inputTokens === null ? null : Number(usage.inputTokens),
        outputTokens:
          usage.outputTokens === null ? null : Number(usage.outputTokens),
      }
    }

    it('finishes earlier batches of a resumed session on the last upload and on replay', async () => {
      const nativeRef = 'claude-code:long'
      const first = await org.addExecution('long_first', {
        nativeRef,
        startedAt: BigInt(org.at),
        finishedAt: BigInt(org.at + 50),
      })
      const last = await org.addExecution('long_last', {
        nativeRef,
        startedAt: BigInt(org.at + 100),
        finishedAt: BigInt(org.at + 150),
      })
      const request = reading(`claude:${org.id('long')}`, {
        nativeSessionId: 'long',
        observedAt: org.at + 10,
      })
      for (const inserted of [1, 0]) {
        const scan = { id: randomUUID(), nativeSessionId: 'long' }
        expect(
          await send(last, {
            observations: [request],
            scan: { ...scan, done: false },
          })
        ).toMatchObject({ inserted })
        expect(
          await send(last, {
            observations: [],
            scan: { ...scan, done: true },
            final: true,
          })
        ).toMatchObject({ removed: 0 })
        expect(await totals(first)).toMatchObject({
          requestCount: 1,
          completeness: 'complete',
          incompleteReasons: [],
        })
      }
    })

    it('keeps one record per request through every source and re-read', async () => {
      const execution = await org.addExecution('states', {
        nativeRef: 'claude-code:states',
      })
      const other = await org.addExecution('states_other', {
        nativeRef: 'claude-code:states-other',
      })
      const a = `claude:${org.id('a')}`
      const b = `claude:${org.id('b')}`
      const inSession = { nativeSessionId: 'states' }
      const outputOf = async (key: string) =>
        (await records(execution)).find((row) => row.requestKey === key)

      expect(
        await send(execution, { observations: [reading(a, inSession)] })
      ).toMatchObject({ inserted: 1, updated: 0, unchanged: 0 })

      expect(
        await send(execution, {
          observations: [reading(a, { ...inSession, outputTokens: 500 })],
        })
      ).toMatchObject({ inserted: 0, updated: 1 })

      await send(execution, {
        observations: [
          reading(a, {
            ...inSession,
            source: 'telemetry',
            outputTokens: 480,
            harnessEstimate: 0.02,
          }),
        ],
      })
      const merged = await outputOf(a)
      expect(merged).toMatchObject({ source: 'transcript', outputTokens: 500 })
      expect(merged?.harnessEstimate?.toString()).toBe('0.02')

      const scan = {
        observations: [
          reading(a, { ...inSession, outputTokens: 450 }),
          reading(b, { ...inSession, outputTokens: 7 }),
        ],
        scan: { id: randomUUID(), nativeSessionId: 'states', done: true },
      }
      expect(await send(execution, scan)).toMatchObject({
        inserted: 1,
        updated: 1,
        removed: 0,
      })
      expect(await outputOf(a)).toMatchObject({ outputTokens: 450 })
      expect((await outputOf(a))?.harnessEstimate?.toString()).toBe('0.02')

      const before = await records(execution)
      const again = { inserted: 0, updated: 0, unchanged: 2, removed: 0 }
      expect(await send(execution, scan)).toMatchObject(again)
      expect(await records(execution)).toEqual(before)
      expect(
        await send(execution, {
          ...scan,
          scan: { ...scan.scan, id: randomUUID() },
        })
      ).toMatchObject(again)

      expect(
        await send(other, {
          observations: [
            reading(a, {
              nativeSessionId: 'states-other',
              outputTokens: 9_000,
            }),
          ],
        })
      ).toMatchObject({ inserted: 0, updated: 0, conflicts: 1 })
      expect(await outputOf(a)).toMatchObject({ outputTokens: 450 })
      expect(await totals(execution)).toMatchObject({
        inputTokens: 2_000,
        outputTokens: 457,
        requestCount: 2,
      })
    })

    it('replaces what a finished re-read did not find, except background and other sessions', async () => {
      const execution = await org.addExecution('scan', {
        nativeRef: 'claude-code:scan',
        finishedAt: BigInt(org.at),
      })
      const key = (name: string) => `claude:${org.id(name)}`
      const inSession = { nativeSessionId: 'scan' }
      await send(execution, {
        observations: [
          reading(key('gone'), inSession),
          reading(key('kept'), inSession),
          reading(key('title'), {
            ...inSession,
            source: 'telemetry',
            querySource: 'background',
          }),
          reading(key('earlier'), { nativeSessionId: 'before-clear' }),
        ],
      })
      const legacy = (id: string, sessionId: string) => ({
        id: org.id(id),
        tenantId: org.tenantId,
        executionId: execution,
        source: 'transcript',
        requestKey: `legacy:history-scan:claude:${sessionId}:msg:${org.id(id)}`,
        inputTokens: 5,
        outputTokens: 5,
        observedAt: BigInt(org.at),
        ...org.stamps,
      })
      await prisma.usageObservation.createMany({
        data: [legacy('old_scan', 'scan'), legacy('old_other', 'unread')],
      })

      const scan = { id: randomUUID(), nativeSessionId: 'scan' }
      expect(
        await send(execution, {
          observations: [],
          scan: { ...scan, done: true },
          final: true,
        })
      ).toMatchObject({ removed: 0 })

      await send(execution, {
        observations: [reading(key('new'), inSession)],
        scan: { ...scan, done: false },
      })
      expect(await totals(execution)).toMatchObject({
        requestCount: 6,
        inputTokens: 5_005,
        incompleteReasons: ['older-reader'],
      })
      expect(await records(execution)).toHaveLength(7)
      expect(
        await send(execution, {
          observations: [reading(key('kept'), inSession)],
          scan: { ...scan, done: true },
          final: true,
        })
      ).toMatchObject({ removed: 2 })
      expect((await records(execution)).map((row) => row.requestKey)).toEqual(
        [
          key('earlier'),
          key('kept'),
          key('new'),
          key('title'),
          legacy('old_other', 'unread').requestKey,
        ].sort()
      )
      expect(await totals(execution)).toMatchObject({
        completeness: 'partial',
        incompleteReasons: ['older-reader'],
      })
    })

    it('stores the same request once when two uploads arrive at the same moment', async () => {
      const execution = await org.addExecution('race', {
        nativeRef: 'claude-code:race',
      })
      const keys = Array.from(
        { length: 60 },
        (_, index) => `claude:${org.id(`race${index}`)}`
      )
      const upload = (outputTokens: number, order: string[]) =>
        send(execution, {
          observations: order.map((requestKey) =>
            reading(requestKey, { nativeSessionId: 'race', outputTokens })
          ),
        })
      const results = await Promise.all([
        upload(10, keys),
        upload(30, [...keys].reverse()),
        upload(20, keys),
      ])
      expect(results.reduce((sum, result) => sum + result.inserted, 0)).toBe(60)
      expect(await totals(execution)).toMatchObject({
        inputTokens: 60_000,
        outputTokens: 1_800,
        requestCount: 60,
      })
    })

    it('stores a request once when two executions without a session send it at the same moment', async () => {
      const [first, second] = await Promise.all([
        org.addExecution('blind_a'),
        org.addExecution('blind_b'),
      ])
      const requestKey = `claude:${org.id('blind')}`
      await Promise.all(
        [first, second].map((execution) =>
          send(execution, { observations: [reading(requestKey)] })
        )
      )
      const rows = await prisma.usageObservation.findMany({
        where: { tenantId: org.tenantId, requestKey },
      })
      expect(rows).toHaveLength(1)
      const usage = await prisma.executionUsage.findMany({
        where: {
          tenantId: org.tenantId,
          executionId: { in: [first, second] },
        },
      })
      expect(usage.reduce((sum, row) => sum + (row.requestCount ?? 0), 0)).toBe(
        1
      )
    })

    it('gives a request to the execution that ran at its time, and moves it when that changes', async () => {
      const nativeRef = 'claude-code:shared'
      const first = await org.addExecution('shared_1', {
        nativeRef,
        startedAt: BigInt(org.at),
      })
      const key = (name: string) => `claude:${org.id(name)}`
      const at = (offset: number, name: string) =>
        reading(key(name), {
          nativeSessionId: 'shared',
          observedAt: org.at + offset,
        })
      await send(first, { observations: [at(10, 's1'), at(100, 's2')] })
      expect(await totals(first)).toMatchObject({ requestCount: 2 })

      const second = await org.addExecution('shared_2', {
        nativeRef,
        startedAt: BigInt(org.at + 50),
      })
      const child = await org.addExecution('shared_child', {
        nativeRef: `${nativeRef}#helper`,
        startedAt: BigInt(org.at + 60),
      })
      expect(
        await send(second, { observations: [at(10, 's1'), at(100, 's2')] })
      ).toMatchObject({ updated: 1, unchanged: 1 })
      expect(await totals(first)).toMatchObject({
        requestCount: 1,
        inputTokens: 1_000,
      })
      expect(await totals(second)).toMatchObject({
        requestCount: 1,
        inputTokens: 1_000,
      })
      expect(await records(child)).toEqual([])
    })

    it('never writes into a project that the caller may not write to', async () => {
      const secret = await org.addProject('secret')
      const secretRun = await org.addRun(secret)
      const nativeRef = 'claude-code:guarded'
      const mine = await org.addExecution('guarded_mine', {
        nativeRef,
        startedAt: BigInt(org.at),
      })
      const theirs = await org.addExecution('guarded_theirs', {
        nativeRef,
        runId: secretRun,
        startedAt: BigInt(org.at + 50),
      })
      const late = (outputTokens: number) =>
        reading(`claude:${org.id('guarded')}`, {
          nativeSessionId: 'guarded',
          observedAt: org.at + 100,
          outputTokens,
        })
      await send(theirs, { observations: [late(5)] })
      expect(
        await send(mine, { observations: [late(9)] }, async () => false)
      ).toMatchObject({ conflicts: 1, updated: 0 })
      expect((await records(theirs))[0]).toMatchObject({ outputTokens: 5 })

      const own = reading(`claude:${org.id('guarded_own')}`, {
        nativeSessionId: 'guarded',
        observedAt: org.at + 100,
      })
      await send(mine, { observations: [own] }, async () => false)
      expect(await records(mine)).toHaveLength(1)
    })

    it('follows the read of a session: open, finished, opened again, file gone', async () => {
      const execution = await org.addExecution('states_read', {
        nativeRef: 'claude-code:read',
      })
      const key = (name: string) => `claude:${org.id(name)}`
      const inSession = { nativeSessionId: 'read' }
      const state = async () => {
        const { completeness, incompleteReasons } = await totals(execution)
        return [completeness, ...incompleteReasons]
      }
      await send(execution, { observations: [reading(key('r1'), inSession)] })
      expect(await state()).toEqual(['partial', 'running'])

      await send(execution, { observations: [], final: true })
      expect(await state()).toEqual(['complete'])

      await send(execution, {
        observations: [
          reading(key('late'), {
            ...inSession,
            source: 'telemetry',
            querySource: 'background',
          }),
        ],
      })
      expect(await state()).toEqual(['complete'])

      await send(execution, { observations: [reading(key('r2'), inSession)] })
      expect(await state()).toEqual(['partial', 'running'])

      await send(execution, { observations: [], fileMissing: true })
      expect(await state()).toEqual(['partial', 'file-missing'])
      await send(execution, {
        observations: [reading(key('r3'), inSession)],
        final: true,
        harnessTotalTokens: 1_000_000,
      })
      expect(await state()).toEqual(['partial', 'tool-total-higher'])
    })

    it('compares the total of a resumed session with everything stored for it', async () => {
      const nativeRef = 'claude-code:resumed'
      const inSession = { nativeSessionId: 'resumed' }
      const key = (name: string) => `claude:${org.id(name)}`
      const first = await org.addExecution('resumed_1', {
        nativeRef,
        startedAt: BigInt(org.at),
        finishedAt: BigInt(org.at + 50),
      })
      const second = await org.addExecution('resumed_2', {
        nativeRef,
        startedAt: BigInt(org.at + 100),
        finishedAt: BigInt(org.at + 150),
      })
      await send(first, {
        observations: [
          reading(key('before'), { ...inSession, inputTokens: 50_000 }),
        ],
        final: true,
      })
      await send(second, {
        observations: [
          reading(key('after'), {
            ...inSession,
            inputTokens: 20_000,
            observedAt: org.at + 120,
          }),
        ],
        final: true,
        harnessTotalTokens: 70_002,
      })
      expect(await totals(second)).toMatchObject({
        inputTokens: 20_000,
        completeness: 'complete',
      })
    })

    it('stores a session of 206 executions in at most 40 queries, the same again and in a race', async () => {
      const maker = org.id('bulk_maker')
      const model = org.id('bulk_model')
      await prisma.aiProvider.create({
        data: { id: org.id('aiprv'), key: maker, name: 'Maker', ...org.stamps },
      })
      await prisma.aiModel.create({
        data: {
          id: org.id('aimdl'),
          key: model,
          name: 'Model',
          providerKey: maker,
          aliases: [],
          ...org.stamps,
        },
      })
      await prisma.aiRoute.create({
        data: {
          id: org.id('airte'),
          key: `direct:${maker}`,
          name: 'Direct',
          ...org.stamps,
        },
      })
      await prisma.aiModelRoutePricing.create({
        data: {
          id: org.id('aimrp'),
          modelKey: model,
          routeKey: `direct:${maker}`,
          providerKey: maker,
          inputPerMillion: 2,
          outputPerMillion: 10,
          effectiveFrom: 0n,
          createdAt: org.stamps.createdAt,
        },
      })

      /** 477 requests in the first 150 executions; the other 56 own none. */
      async function resumedSession(name: string) {
        const executions: string[] = []
        for (let index = 0; index < 206; index += 1)
          executions.push(
            await org.addExecution(`${name}_${index}`, {
              nativeRef: `claude-code:${name}`,
              startedAt: BigInt(org.at + index * 100),
              finishedAt: BigInt(org.at + index * 100 + 50),
            })
          )
        const body: RecordUsageInput = {
          observations: Array.from({ length: 477 }, (_, index) =>
            reading(`claude:${org.id(`${name}${index}`)}`, {
              rawModel: model,
              nativeSessionId: name,
              observedAt: org.at + (index % 150) * 100 + 10,
            })
          ),
          scan: { id: randomUUID(), nativeSessionId: name, done: true },
          final: true,
          harnessTotalTokens: 477 * 1_001,
        }
        return { executions, body, uploading: executions[149]! }
      }

      const stored = async (executions: string[]) => {
        const where = {
          tenantId: org.tenantId,
          executionId: { in: executions },
        }
        const [usage, days] = await Promise.all([
          prisma.executionUsage.findMany({ where }),
          prisma.usageDailyTotal.findMany({ where }),
        ])
        const byExecution = new Map(usage.map((row) => [row.executionId, row]))
        return {
          usage: executions.map((id) => {
            const row = byExecution.get(id)
            return [
              row?.completeness,
              row?.incompleteReasons,
              row?.requestCount,
              Number(row?.inputTokens),
              row?.apiValue?.toFixed(),
              row?.lastReadAt !== null,
            ]
          }),
          dailyRequests: days.reduce((sum, row) => sum + row.requests, 0),
        }
      }
      const expected = {
        usage: Array.from({ length: 206 }, (_, index) => {
          const requests = index < 27 ? 4 : index < 150 ? 3 : 0
          return requests
            ? [
                'complete',
                [],
                requests,
                requests * 1_000,
                new Prisma.Decimal(requests).mul('0.00201').toFixed(),
                true,
              ]
            : ['unavailable', [], 0, 0, undefined, true]
        }),
        dailyRequests: 477,
      }

      async function measured(uploading: string, body: RecordUsageInput) {
        const started = performance.now()
        return withDatabaseQueryCount(async (count) => {
          const result = await send(uploading, body)
          return { result, queries: count.queries }
        })
      }

      try {
        const long = await resumedSession('bulk')
        const first = await measured(long.uploading, long.body)
        expect(first.result).toMatchObject({ inserted: 477, conflicts: 0 })
        expect(await stored(long.executions)).toEqual(expected)
        expect.soft(first.queries).toBeLessThanOrEqual(40)

        const again = await measured(long.uploading, long.body)
        expect(again.result).toMatchObject({
          inserted: 0,
          updated: 0,
          unchanged: 477,
        })
        expect(await stored(long.executions)).toEqual(expected)
        expect.soft(again.queries).toBeLessThanOrEqual(40)

        const race = await resumedSession('bulkrace')
        const both = await Promise.all([
          send(race.uploading, race.body),
          send(race.executions[0]!, race.body),
        ])
        expect(both[0].inserted + both[1].inserted).toBe(477)
        expect(await stored(race.executions)).toEqual(expected)
      } finally {
        await prisma.aiModelRoutePricing.deleteMany({
          where: { modelKey: model },
        })
        await prisma.aiModel.delete({ where: { key: model } })
        await prisma.aiRoute.delete({ where: { key: `direct:${maker}` } })
        await prisma.aiProvider.delete({ where: { key: maker } })
      }
    }, 120_000)

    it('takes the speed from the launch when the tool does not write it', async () => {
      const execution = await org.addExecution('fast', {
        runtimeConfiguration: {
          options: [{ semanticKey: 'service-tier', effectiveValue: 'fast' }],
        },
      })
      await send(execution, {
        observations: [
          reading(`codex:${org.id('silent')}`),
          reading(`codex:${org.id('stated')}`, { speed: 'standard' }),
        ],
      })
      expect((await records(execution)).map((row) => row.speed)).toEqual([
        'fast',
        'standard',
      ])
    })

    it('lists the native sessions of a machine in pages', async () => {
      const machineId = org.id('machine')
      await prisma.machine.create({
        data: {
          id: machineId,
          tenantId: org.tenantId,
          label: 'worker',
          ...org.stamps,
        },
      })
      const add = async (
        name: string,
        data: Parameters<typeof org.addExecution>[1]
      ) => {
        const id = await org.addExecution(name, data)
        await prisma.executionRuntimeBinding.create({
          data: {
            executionId: id,
            tenantId: org.tenantId,
            machineId,
            provider: 'local',
            authority: 'projects',
          },
        })
        return id
      }
      const at = BigInt(org.at)
      const old = await add('list_old', {
        nativeRef: 'claude-code:one',
        createdAt: at,
        finishedAt: at,
      })
      const again = await add('list_again', {
        nativeRef: 'claude-code:one',
        createdAt: at + 10n,
        finishedAt: at + 20n,
      })
      const open = await add('list_open', {
        nativeRef: 'claude-code:two',
        createdAt: at + 30n,
      })
      await add('list_child', { nativeRef: 'claude-code:two#a1' })
      await add('list_none', {})
      const page = async (query: { [key: string]: unknown }) =>
        (
          await listNativeOnMachine(org.tenantId, machineId, {
            limit: 10,
            ...query,
          })
        ).map((row) => row.id)
      expect(await page({})).toEqual([open, again, old])
      expect(await page({ limit: 2 })).toEqual([open, again])
      expect(await page({ limit: 2, after: again })).toEqual([old])
      expect(await page({ since: org.at + 5 })).toEqual([open, again])
      // One execution brings the others of its session, whatever their age.
      expect(await page({ executionId: again, since: org.at + 5 })).toEqual([
        again,
        old,
      ])
    })

    it('replaces only the counts that a later self-report has, and drops the report for real records', async () => {
      const execution = await org.addExecution('report')
      await recordClientUsage(org.tenantId, execution, { inputTokens: 900 })
      await recordClientUsage(org.tenantId, execution, {
        outputTokens: 70,
        costEstimate: 0.5,
      })
      const [report] = await records(execution)
      expect(report).toMatchObject({
        requestKey: `client:${execution}`,
        grain: 'session-total',
        inputTokens: 900,
        cachedInputTokens: null,
        outputTokens: 70,
        billedCost: null,
      })
      expect(report?.harnessEstimate?.toString()).toBe('0.5')
      expect(await totals(execution)).toMatchObject({
        inputTokens: 900,
        incompleteReasons: ['self-reported'],
      })

      await send(execution, {
        observations: [reading(`claude:${org.id('real')}`)],
      })
      expect(await totals(execution)).toMatchObject({
        inputTokens: 1_000,
        outputTokens: 1,
        requestCount: 1,
      })
    })
  }
)
