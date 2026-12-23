import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { AgentSession } from '@876/projects/contracts'
import { disconnectDb } from '../../../db/index.js'
import { withDatabaseQueryCount } from '../../../db/query-count.js'
import * as service from '../agent-session.service.js'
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

    /** The same session through the whole-Run read, which `retrieve` still is. */
    const wholeRunRead = async (organizationId: string, id: string) => {
      const read = await service.retrieve(organizationId, id)
      expect(read.error).toBeNull()
      return canonical(read.data!)
    }
    const listed = async (
      fixture: SessionTreeFixture,
      query: Parameters<typeof service.list>[1]
    ) => {
      const read = await service.list(fixture.organizationId, query)
      expect(read.error).toBeNull()
      return read.data!.sessions
    }

    it('lists each root as the whole-Run read shows it', async () => {
      const sessions = await listed(small, { state: 'all', limit: 200 })
      expect(sessions.length).toBeGreaterThan(8)
      for (const session of sessions)
        expect(canonical(session)).toEqual(
          await wholeRunRead(small.organizationId, session.id)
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
      const parent = await wholeRunRead(small.organizationId, small.workerId)
      const workers = await listed(small, {
        state: 'all',
        parentId: small.workerId,
        limit: 200,
      })
      expect(workers).toHaveLength(parent.children!.length)
      expect(
        workers.map(canonical).toSorted((a, b) => a.id.localeCompare(b.id))
      ).toEqual(parent.children)
    })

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

    it('reads a list with six statements whatever the Run holds', async () => {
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
        expect(queries).toBeLessThanOrEqual(6)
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
            await wholeRunRead(fixture.organizationId, result.data!.session.id)
          )
          expect(milliseconds).toBeLessThan(3_000)
          ;(counts[name] ??= []).push(queries)
        }
      // Two for the tenant, three to read the session back and the COMMIT; the
      // rest are the locks and writes of the start itself.
      expect(counts).toEqual({
        again: [13, 13],
        worker: [23, 23],
        root: [20, 20],
      })
    })
  }
)
