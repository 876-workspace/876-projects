import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import type { Prisma } from '../../../db/generated/prisma/client.js'
import { disconnectDb, prisma } from '../../../db/index.js'
import { createIssueFixture } from '../../../test/issue-fixture.js'
import {
  takeOverExecutions,
  updateProcessRuntime,
} from '../../delivery/delivery.repository.js'
import { releaseLapsed } from '../../issue-claims/issue-claim.service.js'
import * as repository from '../agent-session.repository.js'

const tenantId = 'prjten_endings'
const projectId = 'prj_endings'
const runId = 'imprun_endings'
const NOW = BigInt(Math.floor(Date.now() / 1000))
const HOUR = 3600n
const DAY = 24n * HOUR
const base = { tenantId, createdAt: NOW - 5n * DAY, updatedAt: NOW - 5n * DAY }

type Binding = Partial<Prisma.ExecutionRuntimeBindingUncheckedCreateInput>

let issueNumber = 0

async function session(
  id: string,
  data: Partial<Prisma.ExecutionUncheckedCreateInput> = {},
  binding?: Binding
) {
  await prisma.execution.create({
    data: {
      ...base,
      id,
      runId,
      role: 'implementer',
      status: 'running',
      sessionTitle: id,
      startedAt: NOW - HOUR,
      lastServerActivityAt: NOW,
      ...data,
    },
  })
  if (binding)
    await prisma.executionRuntimeBinding.create({
      data: {
        tenantId,
        executionId: id,
        provider: '876-daemon',
        authority: 'projects',
        runtimeStatus: 'running',
        runtimeUpdatedAt: NOW,
        heartbeatAt: NOW,
        ...binding,
      },
    })
}

/** A launch `parent` asked for, with the queued Execution that waits on it. */
async function launch(
  id: string,
  parent: string,
  options: { execution?: boolean; state?: string } = {}
) {
  if (options.execution ?? true)
    await session(
      id,
      {
        parentExecutionId: parent,
        status: 'queued',
        startedAt: null,
        lastServerActivityAt: null,
      },
      { runtimeStatus: 'pending', heartbeatAt: null }
    )
  await prisma.runDispatchItem.create({
    data: {
      ...base,
      id: `rdi_${id}`,
      runId,
      parentExecutionId: parent,
      issueId: 'iss_endings_run',
      taskId: id,
      briefId: 'impbrf_endings',
      spec: {},
      policy: {},
      state: options.state ?? 'queued',
    },
  })
}

async function claim(executionId: string) {
  const issueId = `iss_endings_${executionId}`
  issueNumber += 1
  await createIssueFixture({
    data: {
      ...base,
      id: issueId,
      projectId,
      number: issueNumber,
      identifier: `END-${issueNumber}`,
      title: executionId,
    },
  })
  await prisma.issueClaim.create({
    data: {
      ...base,
      id: `iclm_${executionId}`,
      projectId,
      issueId,
      runId,
      executionId,
      scopePaths: [],
      startedAt: base.createdAt,
      lastHeartbeatAt: base.createdAt,
    },
  })
}

/** What the one-minute cron does to sessions and claims. */
const reconcile = () =>
  prisma.$transaction(async (tx) => {
    await repository.reconcileOrphans(tx, tenantId, NOW)
    await repository.reconcile(tx, tenantId, NOW)
    await releaseLapsed(tx, tenantId, NOW)
  })

const execution = (id: string) =>
  prisma.execution.findUniqueOrThrow({ where: { id } })
const launchState = async (id: string) =>
  (
    await prisma.runDispatchItem.findUniqueOrThrow({
      where: { id: `rdi_${id}` },
    })
  ).state
const released = async (id: string) =>
  (
    await prisma.issueClaim.findUniqueOrThrow({
      where: { id: `iclm_${id}` },
    })
  ).releasedAt !== null
const reports = (executionId: string) =>
  prisma.executionReport.findMany({ where: { tenantId, executionId } })

const exit = (executionId: string, exitCode: number) =>
  updateProcessRuntime({
    tenantId,
    runId,
    executionId,
    runtimeStatus: 'exited',
    exitCode,
    exitedAt: NOW - 200n,
    updatedAt: NOW - 200n,
  })

describe.runIf(process.env.PROJECTS_DELIVERY_DB_TESTS === '1')(
  'how sessions end',
  () => {
    beforeEach(async () => {
      issueNumber = 0
      await prisma.tenant.deleteMany({ where: { id: tenantId } })
      await prisma.tenant.create({
        data: {
          id: tenantId,
          organizationId: 'org_endings',
          createdAt: base.createdAt,
          updatedAt: base.updatedAt,
        },
      })
      await prisma.project.create({
        data: {
          ...base,
          id: projectId,
          name: 'Endings',
          key: 'END',
          slug: 'endings',
        },
      })
      await createIssueFixture({
        data: {
          ...base,
          id: 'iss_endings_run',
          projectId,
          number: 900,
          identifier: 'END-900',
          title: 'Run Issue',
        },
      })
      await prisma.run.create({
        data: {
          ...base,
          id: runId,
          issueId: 'iss_endings_run',
          projectId,
          number: 1,
          title: 'Run',
          status: 'implementing',
          targets: [],
        },
      })
      await session('parent', { role: 'orchestrator' })
    })

    afterAll(async () => {
      await prisma.tenant.deleteMany({ where: { id: tenantId } })
      await disconnectDb()
    })

    it.each([0, 1])(
      'keeps the outcome a worker gave when its process then exits %i',
      async (code) => {
        await session(
          'worker',
          {
            parentExecutionId: 'parent',
            status: 'completed',
            sessionOutcome: 'completed',
            finishedAt: NOW - 300n,
          },
          {}
        )
        await exit('worker', code)
        await reconcile()
        expect(await execution('worker')).toMatchObject({
          status: 'completed',
          sessionOutcome: 'completed',
        })
        expect(await reports('worker')).toEqual([])
      }
    )

    it('hands off a worker that exited 0 without a report', async () => {
      await session('worker', { parentExecutionId: 'parent' }, {})
      await exit('worker', 0)
      await reconcile()
      expect(await execution('worker')).toMatchObject({
        status: 'completed',
        sessionOutcome: 'handed_off',
        reportResult: 'partial',
      })
      expect(await reports('worker')).toMatchObject([
        {
          kind: 'recovery',
          result: 'partial',
          summary: expect.stringContaining(
            'exited with code 0 without a report. Review the working tree.'
          ),
        },
      ])
    })

    it("does not take the daemon's own report for the worker's", async () => {
      await session('worker', { parentExecutionId: 'parent' }, {})
      await prisma.executionReport.create({
        data: {
          ...base,
          id: 'agexrpt_daemon',
          executionId: 'worker',
          sequence: 1,
          kind: 'recovery',
          status: 'final',
          result: 'failed',
          title: 'Recovery report (synthetic): exit',
          summary: 'Written by the daemon.',
          bodyMarkdown: 'Body',
          sourceRef: 'daemon:recovery:worker',
          submittedAt: NOW - 250n,
        },
      })
      await exit('worker', 0)
      await reconcile()
      expect(await execution('worker')).toMatchObject({
        sessionOutcome: 'handed_off',
        reportResult: 'partial',
      })
    })

    it('fails a worker that exited 1 without a report', async () => {
      await session('worker', { parentExecutionId: 'parent' }, {})
      await exit('worker', 1)
      await reconcile()
      expect(await execution('worker')).toMatchObject({
        status: 'failed',
        sessionOutcome: 'failed',
        reportResult: 'failed',
      })
    })

    it('cancels the queued launches of an ended session and leaves a running one', async () => {
      await launch('queued', 'parent')
      await claim('queued')
      await session('running', { parentExecutionId: 'parent' }, {})
      await prisma.runDispatchItem.create({
        data: {
          ...base,
          id: 'rdi_running',
          runId,
          parentExecutionId: 'parent',
          issueId: 'iss_endings_run',
          taskId: 'running',
          briefId: 'impbrf_endings',
          spec: {},
          policy: {},
          state: 'running',
        },
      })
      await launch('unposted', 'parent', { execution: false })
      // A local fallback: the request still waits, but the worker has started.
      await launch('started', 'parent', { execution: false })
      await session('started', { parentExecutionId: 'parent' }, {})
      await reconcile()
      expect(await launchState('queued')).toBe('queued')

      await prisma.$transaction(async (tx) => {
        await tx.execution.update({
          where: { id: 'parent' },
          data: {
            status: 'completed',
            sessionOutcome: 'completed',
            finishedAt: NOW,
          },
        })
      })
      await reconcile()

      expect(
        await prisma.runDispatchItem.findUniqueOrThrow({
          where: { id: 'rdi_queued' },
        })
      ).toMatchObject({ state: 'cancelled', reasonDetail: 'session ended' })
      expect(await execution('queued')).toMatchObject({
        sessionOutcome: 'cancelled',
      })
      expect(await released('queued')).toBe(true)
      expect(await launchState('unposted')).toBe('cancelled')
      expect(await launchState('running')).toBe('running')
      expect(await launchState('started')).toBe('queued')
      expect((await execution('running')).finishedAt).toBeNull()
      expect((await execution('started')).finishedAt).toBeNull()
    })

    it('keeps the launches a successor takes over', async () => {
      await launch('unposted', 'parent', { execution: false })
      await session('successor', { role: 'orchestrator' })
      await prisma.$transaction((tx) =>
        takeOverExecutions(
          tx,
          {
            id: runId,
            tenantId,
            projectId,
            issueId: 'iss_endings_run',
          },
          'successor',
          ['parent'],
          NOW
        )
      )
      await reconcile()
      expect(
        await prisma.runDispatchItem.findUniqueOrThrow({
          where: { id: 'rdi_unposted' },
        })
      ).toMatchObject({ state: 'queued', parentExecutionId: 'successor' })
    })

    it('ends a connected binding nothing has heard from, and its claim', async () => {
      await session(
        'worker',
        { startedAt: NOW - 4n * DAY, lastServerActivityAt: NOW - 4n * DAY },
        {
          runtimeStatus: 'connected',
          heartbeatAt: null,
          runtimeUpdatedAt: NOW - 4n * DAY,
        }
      )
      await claim('worker')
      await reconcile()
      expect(await execution('worker')).toMatchObject({
        status: 'failed',
        sessionOutcome: 'failed',
      })
      expect(await released('worker')).toBe(true)
    })

    it.each([
      ['an observed session whose machine', { provider: 'local' as const }],
      ['a binding with no heartbeat that', { heartbeatAt: null }],
    ])('keeps %s has been silent for ten minutes', async (_, shape) => {
      const then = NOW - 600n
      await session(
        'worker',
        { lastServerActivityAt: then },
        {
          authority: 'observed',
          heartbeatAt: then,
          runtimeUpdatedAt: then,
          ...shape,
        }
      )
      await claim('worker')
      await reconcile()
      expect((await execution('worker')).finishedAt).toBeNull()
      expect(await released('worker')).toBe(false)
    })
  }
)
