import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { Client } from 'pg'
import { END_REASON_COPY, parseEndReason } from '@876/projects/agent-end-reason'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { disconnectDb, prisma } from '../../../db/index.js'
import { generateId } from '../../../platform/ids.js'
import { createIssueFixture } from '../../../test/issue-fixture.js'
import { completeRun } from '../../delivery/delivery.finalization-service.js'
import { takeOverExecutions } from '../../delivery/delivery.repository.js'
import { endSchema } from '../agent-session.schemas.js'
import { end } from '../agent-session.service.js'
import { reconcile } from '../agent-session.repository.js'

const suffix = randomUUID().replaceAll('-', '')
const tenantId = `prjten_${suffix}`
const organizationId = `org_${suffix}`
const projectId = `prj_${suffix}`
const issueId = `iss_${suffix}`
const runId = `imprun_${suffix}`
const at = BigInt(Math.floor(Date.now() / 1000))
const stamp = { createdAt: at, updatedAt: at }

/** A running session with one to-do, and its attempt, per given status. */
async function session(
  name: string,
  todos: string[],
  silentSince = at,
  inRun = runId
) {
  const id = `agex_${name}_${suffix}`
  await prisma.execution.create({
    data: {
      ...stamp,
      id,
      tenantId,
      runId: inRun,
      role: 'implementer',
      status: 'running',
      sessionTitle: name,
      startedAt: silentSince,
      lastServerActivityAt: silentSince,
    },
  })
  for (const [position, status] of todos.entries()) {
    const taskId = `itask_${name}_${position}_${suffix}`
    await prisma.runTask.create({
      data: {
        ...stamp,
        id: taskId,
        tenantId,
        projectId,
        issueId,
        title: `To-do ${position}`,
        status,
        position,
        createdByExecutionId: id,
        assignedExecutionId: id,
      },
    })
    await prisma.runTaskAttempt.create({
      data: {
        ...stamp,
        id: `iatt_${name}_${position}_${suffix}`,
        tenantId,
        runId: inRun,
        taskId,
        executionId: id,
        attemptNumber: 1,
        status,
      },
    })
  }
  return id
}

const execution = (id: string) =>
  prisma.execution.findUniqueOrThrow({ where: { id } })

async function todos(id: string) {
  const tasks = await prisma.runTask.findMany({
    where: { assignedExecutionId: id },
    orderBy: { position: 'asc' },
    select: { status: true, attempts: { select: { status: true } } },
  })
  return tasks.map((task) => [task.status, task.attempts[0]?.status])
}

describe.runIf(process.env.PROJECTS_DELIVERY_DB_TESTS === '1')(
  'the record of an ended session',
  () => {
    beforeAll(async () => {
      await prisma.tenant.create({
        data: { id: tenantId, organizationId, ...stamp },
      })
      await prisma.project.create({
        data: {
          id: projectId,
          tenantId,
          key: 'RECORD',
          slug: suffix,
          name: 'Record',
          ...stamp,
        },
      })
      await createIssueFixture({
        data: {
          id: issueId,
          tenantId,
          projectId,
          number: 1,
          identifier: 'RECORD-1',
          title: 'Recorded work',
          ...stamp,
        },
      })
      await prisma.run.create({
        data: {
          id: runId,
          tenantId,
          projectId,
          issueId,
          number: 1,
          title: 'Run',
          targets: [],
          status: 'implementing',
          startedAt: at,
          ...stamp,
        },
      })
      // Keeps the Run open when one of the sessions below ends.
      await session('keeper', [])
    })

    afterAll(async () => {
      await prisma.tenant.delete({ where: { id: tenantId } })
      await disconnectDb()
    })

    it('skips the open to-dos of a completed session and says how many', async () => {
      const id = await session('completed', [
        'pending',
        'in-progress',
        'completed',
      ])

      const ended = await end(organizationId, id, {
        outcome: 'completed',
        summary: 'Done',
      })

      expect(ended.error).toBeNull()
      expect(ended.data!.warnings).toEqual([
        {
          code: 'TODOS_SKIPPED',
          message: '2 open to-dos were skipped.',
          required: false,
        },
      ])
      expect(ended.data!.taskCounts).toMatchObject({ total: 3, done: 1 })
      expect(await todos(id)).toEqual([
        ['skipped', 'skipped'],
        ['skipped', 'skipped'],
        ['completed', 'completed'],
      ])
    })

    it('completes the Run of a session that left a to-do open', async () => {
      const ownRunId = `${runId}_own`
      await prisma.run.create({
        data: {
          id: ownRunId,
          tenantId,
          projectId,
          issueId,
          number: 2,
          title: 'Own run',
          targets: [],
          status: 'implementing',
          startedAt: at,
          ...stamp,
        },
      })
      const root = await session('root', [], at, ownRunId)
      const id = await session('left-open', ['pending'], at, ownRunId)
      await end(organizationId, id, { outcome: 'completed', summary: 'Done' })

      const completed = await completeRun(organizationId, ownRunId, {
        result: 'completed',
        completionSummary: 'Done',
        finalizingExecutionId: root,
      })

      expect(completed.error).toBeNull()
      expect(completed.data).toMatchObject({ status: 'completed' })
      expect(await todos(id)).toEqual([['skipped', 'skipped']])
    })

    it('stores the outcome of an older tool under the one spelling', async () => {
      const id = await session('older-tool', [])

      const ended = await end(
        organizationId,
        id,
        endSchema.parse({ outcome: 'cancelled', summary: 'Stopped' })
      )

      expect(ended.data!.outcome).toBe('canceled')
      expect(await execution(id)).toMatchObject({
        status: 'canceled',
        sessionOutcome: 'canceled',
      })
    })

    it('gives a session that was taken over a reason that reads back', async () => {
      const id = await session('earlier', ['in-progress'])
      const successorId = generateId('execution')

      await prisma.$transaction((tx) =>
        takeOverExecutions(
          tx,
          { id: runId, tenantId, projectId, issueId },
          successorId,
          [id],
          at
        )
      )

      const reason = parseEndReason((await execution(id)).terminationReason)
      expect(reason).toEqual({
        reason: 'taken-over',
        detail: expect.stringContaining(successorId),
      })
      expect(END_REASON_COPY['taken-over']).toEqual({
        label: expect.stringMatching(/\S/),
        hint: expect.stringMatching(/\S/),
      })
      expect(await todos(id)).toEqual([['skipped', 'skipped']])
    })

    it('skips the open to-dos of a session the server ends', async () => {
      const id = await session('silent', ['pending'], at - 7200n)

      await prisma.$transaction((tx) => reconcile(tx, tenantId, at))

      expect((await execution(id)).status).toBe('canceled')
      expect(await todos(id)).toEqual([['skipped', 'skipped']])
    })

    it('rewrites both spellings into one and refuses any other status', async () => {
      const migration = await readFile(
        new URL(
          '../../../../prisma/migrations/20270101120000_execution_status_spelling/migration.sql',
          import.meta.url
        ),
        'utf8'
      )
      const client = new Client({
        connectionString: process.env.PROJECTS_DATABASE_URL,
      })
      await client.connect()
      try {
        await client.query('BEGIN')
        // The real migration runs on a table of the shape before it, in a
        // schema of its own that is rolled back.
        await client.query(`
          CREATE SCHEMA spelling_before;
          SET LOCAL search_path = spelling_before;
          CREATE TABLE projects_executions (
            id TEXT PRIMARY KEY, status TEXT NOT NULL, session_outcome TEXT,
            finished_at BIGINT);
          INSERT INTO projects_executions VALUES
            ('old', 'cancelled', 'cancelled', 1),
            ('mixed', 'canceled', 'cancelled', 1),
            ('new', 'canceled', NULL, 1),
            ('done', 'completed', 'completed', 1),
            ('open', 'running', NULL, NULL);`)
        const rows = async () =>
          (
            await client.query(
              'SELECT id, status, session_outcome AS outcome, finished_at IS NOT NULL AS ended FROM projects_executions ORDER BY id'
            )
          ).rows

        await client.query(migration)
        const once = await rows()
        expect(once).toEqual([
          {
            id: 'done',
            status: 'completed',
            outcome: 'completed',
            ended: true,
          },
          { id: 'mixed', status: 'canceled', outcome: 'canceled', ended: true },
          { id: 'new', status: 'canceled', outcome: null, ended: true },
          { id: 'old', status: 'canceled', outcome: 'canceled', ended: true },
          { id: 'open', status: 'running', outcome: null, ended: false },
        ])

        await client.query(migration)
        expect(await rows()).toEqual(once)
        await expect(
          client.query(
            "UPDATE projects_executions SET status = 'cancelled' WHERE id = 'open'"
          )
        ).rejects.toMatchObject({
          constraint: 'projects_executions_status_check',
        })
      } finally {
        await client.query('ROLLBACK')
        await client.end()
      }
    })
  }
)
