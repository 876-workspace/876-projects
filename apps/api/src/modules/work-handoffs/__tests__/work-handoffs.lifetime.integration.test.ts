import request from 'supertest'
import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'
import { createApp } from '../../../application.js'
import { disconnectDb, prisma } from '../../../db/index.js'
import { generateId } from '../../../platform/ids.js'
import { nowUnixSeconds } from '../../../platform/timestamps.js'
import { reconcile } from '../../agent-sessions/agent-session.repository.js'
import { countActiveAgentSessions } from '../../agent-sessions/agent-session.service.js'
import {
  endClosedRunExecutions,
  endOrphanExecutions,
  endRunExecutions,
} from '../../delivery/delivery.execution-sweep.js'
import { releaseLapsed } from '../../issue-claims/index.js'
import { closeExpiredHandoffs } from '../work-handoffs.expiry.js'
import * as service from '../work-handoffs.service.js'
import { agentClient, handOver, sessionOf } from './agent-fixture.js'
import { createWorkspace, SERVICE_HEADERS, type Workspace } from './fixture.js'

const DAY = 86_400

describe.runIf(process.env.PROJECTS_DELIVERY_DB_TESTS === '1')(
  'handoff sessions (real Postgres)',
  () => {
    const app = createApp()
    const agent = agentClient(app)
    let workspace: Workspace
    let issue: { id: string; identifier: string }
    let brief: { id: string }
    let second: { id: string }

    beforeEach(async () => {
      workspace = await createWorkspace()
      const { project } = workspace
      const plan = await workspace.createPlan(project, 'Cloud work')
      issue = await workspace.createIssue(project, 'Records')
      brief = await workspace.createPhaseBrief(plan, 1, 'Records', [issue])
      second = await workspace.createPhaseBrief(plan, 2, 'Routes', [
        await workspace.createIssue(project, 'Routes'),
      ])
    })
    afterEach(() => {
      vi.restoreAllMocks()
    })
    afterAll(() => disconnectDb())

    async function started() {
      const given = await handOver(app, workspace, [brief, second])
      await agent('post', '/handoff/items/1/start', given).expect(200)
      return { ...given, ...(await sessionOf(given.handoff.id, 1)) }
    }
    /** Three days without a word from the session or its claim. */
    async function goQuiet(executionId: string, days = 3) {
      const at = BigInt(nowUnixSeconds() - days * DAY)
      await prisma.execution.update({
        where: { id: executionId },
        data: {
          createdAt: at,
          startedAt: at,
          updatedAt: at,
          lastServerActivityAt: at,
        },
      })
      await prisma.issueClaim.updateMany({
        where: { executionId },
        data: { startedAt: at, lastHeartbeatAt: at },
      })
      await prisma.executionRuntimeBinding.updateMany({
        where: { executionId },
        data: { runtimeUpdatedAt: at },
      })
    }
    /** An ordinary session that has been quiet as long. */
    async function ordinary(
      runId: string,
      binding: {
        provider: string
        runtimeStatus: string
        heartbeat?: boolean
      } | null,
      parentExecutionId: string | null = null
    ) {
      const id = generateId('execution')
      const at = BigInt(nowUnixSeconds() - 3 * DAY)
      await prisma.execution.create({
        data: {
          id,
          tenantId: workspace.tenantId,
          runId,
          role: parentExecutionId ? 'implementer' : 'orchestrator',
          status: 'running',
          sessionTitle: 'An ordinary session',
          parentExecutionId,
          startedAt: at,
          createdAt: at,
          updatedAt: at,
          lastServerActivityAt: at,
          ...(binding
            ? {
                runtimeBinding: {
                  create: {
                    provider: binding.provider,
                    authority: 'external',
                    runtimeStatus: binding.runtimeStatus,
                    runtimeUpdatedAt: at,
                    heartbeatAt: binding.heartbeat ? at : null,
                  },
                },
              }
            : {}),
        },
      })
      return id
    }
    const now = () => BigInt(nowUnixSeconds())
    const isOpen = async (id: string) =>
      (await prisma.execution.findUniqueOrThrow({ where: { id } }))
        .finishedAt === null

    it('stays out of the live list and the running count', async () => {
      const { session } = await started()
      const row = await prisma.execution.findUniqueOrThrow({
        where: { id: session.id },
      })
      const local = await ordinary(row.runId, {
        provider: 'local',
        runtimeStatus: 'running',
      })
      const at = now()
      await prisma.execution.update({
        where: { id: local },
        data: { startedAt: at, createdAt: at, lastServerActivityAt: at },
      })
      await prisma.executionRuntimeBinding.update({
        where: { executionId: local },
        data: { runtimeUpdatedAt: at, heartbeatAt: at },
      })
      const list = async (state: string) =>
        (
          await request(app)
            .get(
              `/v1/organizations/${workspace.organizationId}/delivery/agent-sessions?state=${state}`
            )
            .set(SERVICE_HEADERS)
            .expect(200)
        ).body.data.sessions.map(({ id }: { id: string }) => id)
      expect(await list('live')).toEqual([local])
      expect((await list('all')).sort()).toEqual([local, session.id].sort())
      expect(
        await countActiveAgentSessions({
          tenantId: workspace.tenantId,
          now: nowUnixSeconds(),
        })
      ).toBe(1)
    })

    describe('cleanup jobs', () => {
      it('the orphan sweep skips a quiet cloud session and ends an ordinary one', async () => {
        const { session } = await started()
        await goQuiet(session.id)
        const lost = await ordinary(session.runId, null)
        const local = await ordinary(session.runId, {
          provider: 'local',
          runtimeStatus: 'connected',
          heartbeat: true,
        })
        const ended = await prisma.$transaction((tx) =>
          endOrphanExecutions(tx, workspace.tenantId, now())
        )
        expect(ended.sort()).toEqual([lost, local].sort())
        expect(await isOpen(session.id)).toBe(true)
      })

      it.each([
        ['stale', null, false],
        ['stale child', null, true],
        [
          'lost binding',
          {
            provider: '876-daemon',
            runtimeStatus: 'connected',
            heartbeat: true,
          },
          false,
        ],
        [
          'ended binding',
          { provider: '876-daemon', runtimeStatus: 'exited' },
          false,
        ],
      ])(
        'reconcile (%s) skips a quiet cloud session and ends an ordinary one',
        async (name, binding, child) => {
          const { session } = await started()
          await goQuiet(session.id)
          if (name === 'ended binding')
            await prisma.executionRuntimeBinding.update({
              where: { executionId: session.id },
              data: { runtimeStatus: 'lost' },
            })
          if (name === 'lost binding')
            await prisma.executionRuntimeBinding.update({
              where: { executionId: session.id },
              data: { heartbeatAt: now() - BigInt(3 * DAY) },
            })
          const quiet = await ordinary(
            session.runId,
            binding,
            child ? session.id : null
          )
          await prisma.$transaction((tx) =>
            reconcile(tx, workspace.tenantId, now())
          )
          expect(await isOpen(quiet)).toBe(false)
          expect(await isOpen(session.id)).toBe(true)
        }
      )

      it('the claim sweep keeps the claim of a quiet cloud session', async () => {
        const { session } = await started()
        await goQuiet(session.id)
        const quiet = await ordinary(session.runId, null)
        const at = now() - BigInt(3 * DAY)
        await prisma.issueClaim.create({
          data: {
            id: generateId('issueClaim'),
            tenantId: workspace.tenantId,
            projectId: workspace.project.id,
            issueId: issue.id,
            runId: session.runId,
            executionId: quiet,
            startedAt: at,
            lastHeartbeatAt: at,
            createdAt: at,
            updatedAt: at,
          },
        })
        const { released } = await prisma.$transaction((tx) =>
          releaseLapsed(tx, workspace.tenantId, now())
        )
        expect(released).toBe(1)
        const claims = await prisma.issueClaim.findMany({
          where: { issueId: issue.id, releasedAt: null },
        })
        expect(claims.map(({ executionId }) => executionId)).toEqual([
          session.id,
        ])
        expect(
          (await prisma.issue.findUniqueOrThrow({ where: { id: issue.id } }))
            .status
        ).toBe('in-progress')
      })
    })

    describe('a Run that closes', () => {
      it.each(['merged', 'closed'])(
        'ends the session and releases the item (%s)',
        async (how) => {
          const { handoff, key, session } = await started()
          if (how === 'closed')
            await prisma.run.update({
              where: { id: session.runId },
              data: { status: 'completed' },
            })
          await prisma.$transaction((tx) =>
            how === 'merged'
              ? endRunExecutions(tx, workspace.tenantId, now(), session.runId)
              : endClosedRunExecutions(tx, workspace.tenantId, now())
          )
          const after = await sessionOf(handoff.id, 1)
          expect(after.status).toBe('released')
          expect(after.session.sessionOutcome).toBe('cancelled')
          const refused = await agent('post', '/handoff/items/1/finish', {
            key,
          })
          expect(refused.status).toBe(409)
          expect(refused.body.error.message).toBe(
            'Item 1 was taken back. Stop work on it and go on with the next item.'
          )
          // The Brief is free for another handoff.
          await handOver(app, workspace, [brief])
        }
      )

      it('leaves a finished item finished', async () => {
        const { handoff, key, session } = await started()
        await agent('post', '/handoff/items/1/finish', { key }).expect(200)
        await prisma.$transaction((tx) =>
          endRunExecutions(tx, workspace.tenantId, now(), session.runId)
        )
        const after = await sessionOf(handoff.id, 1)
        expect(after.status).toBe('finished')
        expect(after.session.sessionOutcome).toBe('completed')
      })

      it('does not deadlock with a handoff that closes at the same time', async () => {
        for (let round = 0; round < 5; round += 1) {
          const { handoff, session } = await started()
          await Promise.all([
            prisma.$transaction((tx) =>
              endRunExecutions(tx, workspace.tenantId, now(), session.runId)
            ),
            request(app)
              .post(`${workspace.base}/${handoff.id}/close`)
              .set(SERVICE_HEADERS)
              .expect(200),
          ])
          const after = await sessionOf(handoff.id, 1)
          expect(after.status).toBe('released')
          expect(await isOpen(session.id)).toBe(false)
        }
      })
    })

    it('one request that meets a closing handoff gives one clear result', async () => {
      const { handoff, key } = await handOver(app, workspace, [brief, second])
      const [start] = await Promise.all([
        agent('post', '/handoff/items/1/start', { key }),
        request(app)
          .post(`${workspace.base}/${handoff.id}/close`)
          .set(SERVICE_HEADERS)
          .expect(200),
      ])
      expect([200, 401]).toContain(start.status)
      const item = await prisma.workHandoffItem.findFirstOrThrow({
        where: { handoffId: handoff.id, position: 1 },
        include: { execution: true },
      })
      expect(item.status).toBe('released')
      if (item.execution) expect(item.execution.finishedAt).not.toBeNull()
    })

    describe('expiry', () => {
      const expire = (id: string, secondsAgo: number) =>
        prisma.workHandoff.update({
          where: { id },
          data: { keyExpiresAt: BigInt(nowUnixSeconds() - secondsAgo) },
        })
      const status = async (id: string) => {
        const row = await prisma.workHandoff.findUniqueOrThrow({
          where: { id },
        })
        return [row.status, row.closeReason]
      }

      it('closes a handoff after the grace day and ends its session', async () => {
        const { handoff, session } = await started()
        await expire(handoff.id, DAY - 60)
        await closeExpiredHandoffs()
        expect(await status(handoff.id)).toEqual(['open', null])

        await expire(handoff.id, DAY + 1)
        await closeExpiredHandoffs()
        expect(await status(handoff.id)).toEqual(['closed', 'expired'])
        const after = await sessionOf(handoff.id, 1)
        expect(after.status).toBe('released')
        expect(after.session.finishedAt).not.toBeNull()
        expect(after.session.id).toBe(session.id)
        expect(after.session.issueClaims[0]!.releasedAt).not.toBeNull()
      })

      it('never expires a handoff without a key', async () => {
        const { handoff } = await handOver(app, workspace, [brief], {
          withKey: false,
        })
        await prisma.workHandoff.update({
          where: { id: handoff.id },
          data: { createdAt: 1n },
        })
        await closeExpiredHandoffs()
        expect(await status(handoff.id)).toEqual(['open', null])
      })

      it('goes on when one handoff cannot be closed', async () => {
        const one = await handOver(app, workspace, [brief])
        const two = await handOver(app, workspace, [second])
        await expire(one.handoff.id, DAY * 3)
        await expire(two.handoff.id, DAY * 2)
        vi.spyOn(service, 'closeLockedHandoff').mockRejectedValueOnce(
          new Error('down')
        )
        await expect(closeExpiredHandoffs()).resolves.toMatchObject({
          failed: 1,
        })
        expect(await status(two.handoff.id)).toEqual(['closed', 'expired'])
        await closeExpiredHandoffs()
        expect(await status(one.handoff.id)).toEqual(['closed', 'expired'])
      })
    })
  }
)
