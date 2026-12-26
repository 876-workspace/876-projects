import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { AgentSession } from '@876/projects/contracts'
import { disconnectDb, prisma } from '../../../db/index.js'
import { withDatabaseQueryCount } from '../../../db/query-count.js'
import * as service from '../agent-session.service.js'
import { readSessionFromWholeRun } from './whole-run-read.js'
import {
  createSessionTreeFixture,
  deleteSessionTreeFixture,
  type SessionTreeFixture,
} from './session-tree.fixture.js'

/**
 * Rows the single read returns in no particular order, put in one, so that
 * two reads of the same data compare equal.
 */
const canonical = (session: AgentSession): AgentSession => ({
  ...session,
  tasks: session.tasks?.map((task) => ({
    ...task,
    workerExecutions: task.workerExecutions?.toSorted((a, b) =>
      a.id.localeCompare(b.id)
    ),
  })),
  children: session.children
    ?.map(canonical)
    .toSorted((a, b) => a.id.localeCompare(b.id)),
})
const flatten = (sessions: readonly AgentSession[]): AgentSession[] =>
  sessions.flatMap((session) => [session, ...flatten(session.children ?? [])])

/** Runs `work` and reports the statements and the milliseconds it took. */
async function measured<T>(work: () => Promise<T>) {
  return withDatabaseQueryCount(async (count) => {
    const started = performance.now()
    const result = await work()
    const milliseconds = performance.now() - started
    // COMMIT is recorded a moment after the transaction resolves.
    await new Promise((resolve) => setTimeout(resolve, 20))
    return { result, queries: count.queries, milliseconds }
  })
}

// Needs a throwaway database with every migration applied.
describe.runIf(process.env.PROJECTS_DELIVERY_DB_TESTS === '1')(
  'session reads that never load a whole Run',
  () => {
    const at = Math.floor(Date.now() / 1000)
    let small: SessionTreeFixture
    let large: SessionTreeFixture

    beforeAll(async () => {
      // A frozen clock: both reads of a comparison judge the same moment.
      vi.spyOn(Date, 'now').mockReturnValue(at * 1000)
      small = await createSessionTreeFixture({
        tenant: 'c0',
        now: at,
        size: 30,
      })
      large = await createSessionTreeFixture({
        tenant: 'c1',
        now: at,
        size: 300,
        eventsPerExecution: 40,
      })
    }, 120_000)

    afterAll(async () => {
      vi.restoreAllMocks()
      for (const { tenantId } of [small, large])
        await deleteSessionTreeFixture(tenantId)
      await disconnectDb()
    }, 60_000)

    /** The same session read the long way, by queries of its own. */
    const wholeRunRead = async (fixture: SessionTreeFixture, id: string) =>
      canonical(await readSessionFromWholeRun(fixture.tenantId, id))
    const listed = async (
      fixture: SessionTreeFixture,
      query: Parameters<typeof service.list>[1]
    ) => {
      const read = await service.list(fixture.organizationId, query)
      expect(read.error).toBeNull()
      return read.data!.sessions
    }
    /** A whole-Run read as a list shows it: without Run steps. */
    const asListed = (session: AgentSession) =>
      service.withoutRunSteps([session])[0]!

    it('lists each root as the whole-Run read shows it', async () => {
      const sessions = await listed(small, { state: 'all', limit: 200 })
      expect(sessions.length).toBeGreaterThan(8)
      for (const session of sessions)
        expect(canonical(session)).toStrictEqual(
          asListed(await wholeRunRead(small, session.id))
        )
      // The comparison means something only if the fixture shows this work.
      const all = flatten(sessions)
      const shown = (test: (session: AgentSession) => unknown) =>
        expect(all.some((session) => Boolean(test(session)))).toBe(true)
      shown((session) => session.progressStatus === 'telemetry_lost')
      shown((session) => session.runtimeSummary?.filesTouched.count)
      shown((session) => session.runtimeSummary?.tokens?.in)
      shown((session) => session.runtimeSummary?.currentTool)
      shown((session) => session.report)
      shown((session) => session.accessRequests?.length)
      shown((session) => session.milestones?.length)
      shown((session) => session.attempts?.length)
      shown((session) => (session.attempt ?? 0) > 1)
    })

    it('lists the workers of one session as the whole-Run read shows them', async () => {
      const parent = await wholeRunRead(small, small.workerId)
      const workers = await listed(small, {
        state: 'all',
        parentId: small.workerId,
        limit: 200,
      })
      expect(workers).toHaveLength(parent.children!.length)
      expect(
        workers.map(canonical).toSorted((a, b) => a.id.localeCompare(b.id))
      ).toEqual(parent.children!.map(asListed))
    })

    const sessionIds = async ({ tenantId }: SessionTreeFixture) =>
      (
        await prisma.execution.findMany({
          where: { tenantId },
          select: { id: true },
          orderBy: { id: 'asc' },
        })
      ).map((execution) => execution.id)
    const retrieved = async (fixture: SessionTreeFixture, id: string) => {
      const read = await service.retrieve(fixture.organizationId, id)
      return read.data
    }

    it('retrieves every session as the whole-Run read shows it', async () => {
      let compared = 0
      for (const id of await sessionIds(small)) {
        const read = await retrieved(small, id)
        // An Execution that is no session has no answer in either read.
        if (!read) continue
        expect(canonical(read.session!)).toEqual(await wholeRunRead(small, id))
        compared++
      }
      expect(compared).toBeGreaterThan(20)
    }, 60_000)

    it('retrieves sessions of a Run of 300 as the whole-Run read shows them', async () => {
      const ids = await sessionIds(large)
      const sample = [
        large.workerId,
        ...ids.filter((_, index) => index % 37 === 0),
      ]
      for (const id of sample) {
        const read = await retrieved(large, id)
        if (read)
          expect(canonical(read.session!)).toEqual(
            await wholeRunRead(large, id)
          )
      }
    }, 60_000)

    it('retrieves a session with the same statements whatever its Run holds', async () => {
      const counts = []
      for (const fixture of [small, large]) {
        const read = (isKnown?: () => boolean) =>
          measured(() =>
            service.retrieve(fixture.organizationId, fixture.workerId, isKnown)
          )
        const whole = await read()
        const unchanged = await read(() => true)
        const changed = await read(() => false)
        expect(unchanged.result.data?.session).toBeNull()
        expect(changed.result.data?.session).toEqual(whole.result.data?.session)
        const status = await measured(() =>
          service.status(fixture.organizationId, fixture.workerId)
        )
        expect(status.result.error).toBeNull()
        counts.push([
          whole.queries,
          unchanged.queries,
          changed.queries,
          status.queries,
        ])
      }
      // Two of each are the lookup of the tenant and its delivery module. A read
      // that answers with the session also reads the model catalog, in two.
      expect(counts).toEqual([
        [8, 6, 10, 3],
        [8, 6, 10, 3],
      ])
    })

    it('answers the status of every session with the values the whole session has', async () => {
      let compared = 0
      for (const id of await sessionIds(small)) {
        const read = await retrieved(small, id)
        const status = await service.status(small.organizationId, id)
        if (!read) {
          expect(status.error?.code).toBe('agent-sessions/not-found')
          continue
        }
        const session = read.session!
        // A status does not look its model up in the catalog.
        const { catalogModel: _catalogModel, ...identity } = session.identity
        const { object, revision, quotaWait, ...shared } = status.data!
        expect(object).toBe('agent_session_status')
        expect(revision).toMatch(/^[\w-]{22}$/)
        const { metadata: _metadata, ...runtime } = session.runtime ?? {}
        expect(shared).toEqual({
          id: session.id,
          runId: session.runId,
          parentId: session.parentId,
          projectId: session.projectId,
          briefId: session.briefId,
          nativeRef: session.nativeRef,
          identity,
          state: session.state,
          executionStatus: session.executionStatus,
          processStatus: session.processStatus,
          processAuthority: session.processAuthority,
          runtime: session.runtime ? runtime : null,
          outcome: session.outcome,
          endReason: session.endReason,
          stage: session.stage,
          currentTask: session.currentTask,
          lastActivityAt: session.lastActivityAt,
          endedAt: session.endedAt,
        })
        const waiting = session.runtimeSummary?.waiting
        expect(quotaWait).toEqual(
          waiting?.reason === 'quota'
            ? { since: waiting.since, detail: waiting.detail }
            : null
        )
        compared++
      }
      expect(compared).toBeGreaterThan(20)
    }, 60_000)

    it('never keeps a revision when time alone changed the answer', async () => {
      const ids = (await sessionIds(small)).filter(
        (_, index) => index % 3 === 0
      )
      const seen = new Map<string, string>()
      let turned = 0
      try {
        // Across every threshold: active, no progress, lost telemetry, idle.
        for (const minutes of [0, 2, 4, 6, 14, 16, 31, 61, 130]) {
          vi.mocked(Date.now).mockReturnValue((at + minutes * 60) * 1000)
          for (const id of ids) {
            const read = await retrieved(small, id)
            if (!read) continue
            const answer = JSON.stringify(read.session)
            const before = seen.get(`${id} ${read.revision}`)
            if (before !== undefined) expect(answer).toBe(before)
            else if (minutes > 0) turned++
            seen.set(`${id} ${read.revision}`, answer)
          }
        }
      } finally {
        vi.mocked(Date.now).mockReturnValue(at * 1000)
      }
      expect(turned).toBeGreaterThan(5)
    }, 60_000)

    it('narrows a listing by state, project and limit', async () => {
      const all = await listed(small, { state: 'all', limit: 200 })
      const [first, second] = await listed(small, { state: 'all', limit: 2 })
      expect([first?.id, second?.id]).toEqual([all[0]?.id, all[1]?.id])
      const projectId = small.projectIds[1]
      expect(
        (await listed(small, { state: 'all', projectId, limit: 200 })).map(
          (session) => session.id
        )
      ).toEqual(
        all
          .filter((session) => session.projectId === projectId)
          .map((session) => session.id)
      )
      const ended = await listed(small, { state: 'ended', limit: 200 })
      expect(ended.length).toBeGreaterThan(0)
      expect(ended.every((session) => session.state === 'ended')).toBe(true)
    })

    it('reads a list with eight statements whatever the Run holds', async () => {
      const reads = [small, large].flatMap((fixture) =>
        [
          { limit: 50 },
          { limit: 5 },
          { state: 'all' as const, limit: 100 },
          { state: 'all' as const, parentId: fixture.workerId },
        ].map((query) => () => service.list(fixture.organizationId, query))
      )
      for (const read of reads) {
        const { result, queries, milliseconds } = await measured(read)
        expect(result.data?.sessions.length).toBeGreaterThan(0)
        expect(queries).toBeLessThanOrEqual(8)
        expect(milliseconds).toBeLessThan(3_000)
      }
    })

    it('answers a start as the whole-Run read shows it, in a fixed number of statements', async () => {
      const starts = (fixture: SessionTreeFixture) => ({
        again: {
          title: 'Again',
          nativeRef: fixture.nativeRef,
          unplanned: true,
        },
        worker: { title: 'New', parent: { sessionId: fixture.workerId } },
        root: { title: 'Fresh', unplanned: true, issueKey: fixture.issueKey },
      })
      const counts: Record<string, number[]> = {}
      // The first worker also names a root without a role an orchestrator.
      for (const fixture of [small, large])
        await service.start(fixture.organizationId, starts(fixture).worker)
      for (const fixture of [small, large])
        for (const [name, input] of Object.entries(starts(fixture))) {
          const { result, queries, milliseconds } = await measured(() =>
            service.start(fixture.organizationId, input)
          )
          expect(result.error).toBeNull()
          expect(canonical(result.data!.session)).toEqual(
            await wholeRunRead(fixture, result.data!.session.id)
          )
          expect(milliseconds).toBeLessThan(3_000)
          ;(counts[name] ??= []).push(queries)
        }
      // Two for the tenant, three to read the session back and the COMMIT; a
      // session that names a model reads the catalog in two more. The rest are
      // the locks and writes of the start itself.
      expect(counts).toEqual({
        again: [15, 15],
        worker: [25, 25],
        root: [20, 20],
      })
    })
  }
)
