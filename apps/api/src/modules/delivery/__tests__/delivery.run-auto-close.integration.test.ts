import { randomUUID } from 'node:crypto'
import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'
import { createIssueFixture } from '../../../test/issue-fixture.js'
import { disconnectDb, prisma } from '../../../db/index.js'
import { getWorkStructurePreset } from '../../work-structure/presets.js'
import * as issues from '../../issues/index.js'
import {
  closeFinishedRuns,
  sweepFinishedRuns,
  closeRunsForIssuesSafely,
  closeRunsOfEndedSessionsSafely,
} from '../delivery.run-auto-close.js'
import { closeDeliveredIssues } from '../delivery.run-closeout.js'
import { admitRunCompletion } from '../delivery.run-closer.js'
import { completeRun } from '../delivery.service.js'

// Core answers who is an admin; nobody here is one.
vi.mock('../../../platform/workspace-membership.js', () => ({
  isWorkspaceAdmin: vi.fn().mockResolvedValue(false),
  isWorkspaceMember: vi.fn().mockResolvedValue(true),
}))

describe.runIf(process.env.PROJECTS_DELIVERY_DB_TESTS === '1')(
  'Runs that close with their Issues',
  () => {
    const at = BigInt(Math.floor(Date.now() / 1000))
    let suffix: string
    let tenantId: string
    let organizationId: string
    let projectId: string
    let number: number

    beforeEach(async () => {
      suffix = randomUUID().replaceAll('-', '')
      tenantId = `prjten_${suffix}`
      organizationId = `org_${suffix}`
      projectId = `prj_${suffix}`
      number = 0
      await prisma.tenant.create({
        data: { id: tenantId, organizationId, createdAt: at, updatedAt: at },
      })
      await prisma.project.create({
        data: {
          id: projectId,
          tenantId,
          key: 'RUN',
          slug: suffix,
          name: 'Runs',
          createdAt: at,
          updatedAt: at,
        },
      })
      for (const state of getWorkStructurePreset('software-development')!
        .workflowStates)
        await prisma.workflowState.create({
          data: {
            ...state,
            id: `wfs_${state.key}_${suffix}`,
            tenantId,
            createdAt: at,
            updatedAt: at,
          },
        })
      await prisma.workItemType.create({
        data: {
          id: `wit_${suffix}`,
          tenantId,
          key: 'task',
          name: 'Task',
          iconKey: 'check-square',
          color: '#2563eb',
          hierarchyLevel: 1,
          isDefault: true,
          createdAt: at,
          updatedAt: at,
        },
      })
    })
    afterEach(async () => {
      await prisma.tenant.delete({ where: { id: tenantId } })
    })
    afterAll(disconnectDb)

    async function issue(status: 'in-progress' | 'done' | 'canceled') {
      number += 1
      const id = `iss_${number}_${suffix}`
      await createIssueFixture({
        data: {
          id,
          tenantId,
          projectId,
          number,
          identifier: `RUN-${number}`,
          title: `Issue ${number}`,
          status,
          workflowStateId: `wfs_${status}_${suffix}`,
          typeKey: 'task',
          workItemTypeId: `wit_${suffix}`,
          completedAt: status === 'done' ? at : null,
          canceledAt: status === 'canceled' ? at : null,
          createdAt: at,
          updatedAt: at,
        },
      })
      return id
    }

    /** A Run whose root session is in `session`, or that never ran. */
    async function run(
      issueId: string,
      session: 'completed' | 'running' | null = 'completed',
      options: { status?: string; createdByUserId?: string } = {}
    ) {
      number += 1
      const id = `imprun_${number}_${suffix}`
      await prisma.run.create({
        data: {
          id,
          tenantId,
          projectId,
          issueId,
          number,
          title: 'Delivery',
          status: options.status ?? 'implementing',
          createdByUserId: options.createdByUserId ?? null,
          targets: [],
          createdAt: at,
          updatedAt: at,
        },
      })
      if (session)
        await prisma.execution.create({
          data: {
            id: `agex_${id}`,
            tenantId,
            runId: id,
            role: 'orchestrator',
            status: session,
            personUserId: options.createdByUserId ?? null,
            createdAt: at,
            updatedAt: at,
          },
        })
      return id
    }

    /** A Run step whose plan phase names `issueId`. */
    async function stepNaming(runId: string, issueId: string) {
      const planId = `wpg_${runId}`
      const phaseId = `phase_${runId}`
      await prisma.plan.create({
        data: {
          id: planId,
          tenantId,
          projectId,
          key: runId,
          title: 'Plan',
          kind: 'implementation',
          createdAt: at,
          updatedAt: at,
        },
      })
      await prisma.planPhase.create({
        data: {
          id: phaseId,
          tenantId,
          projectId,
          planId,
          number: 1,
          title: 'Later phase',
          createdAt: at,
          updatedAt: at,
        },
      })
      await prisma.planPhaseIssue.create({
        data: { tenantId, phaseId, issueId, createdAt: at },
      })
      await prisma.runStep.create({
        data: {
          id: `step_${runId}`,
          tenantId,
          runId,
          key: 'phase-1',
          title: 'Later phase',
          sourceRef: `${runId}:${phaseId}`,
          createdAt: at,
          updatedAt: at,
        },
      })
    }

    const stored = (id: string) =>
      prisma.run.findFirstOrThrow({
        where: { id },
        select: { status: true, result: true },
      })
    const sweep = async (dryRun = false) => {
      const result = await closeFinishedRuns(organizationId, {
        dryRun,
        limit: 100,
      })
      return new Map(result.data!.runs.map((row) => [row.runId, row]))
    }

    it.each([
      { here: 'canceled', later: 'completed', closes: true },
      { here: 'completed', later: 'canceled', closes: false },
    ])(
      'finalizes on the last work of any Run: $here here, $later later',
      async ({ here, later, closes }) => {
        const own = await issue('in-progress')
        const finalized = await run(own)
        const other = await run(own)
        for (const [runId, status, finishedAt] of [
          [finalized, here, at - 60n],
          [other, later, at],
        ] as const)
          await prisma.execution.create({
            data: {
              id: `agex_worker_${runId}`,
              tenantId,
              runId,
              role: 'implementer',
              status,
              parentExecutionId: `agex_${runId}`,
              assignedIssueId: own,
              finishedAt,
              createdAt: at,
              updatedAt: at,
            },
          })

        const [step] = await closeDeliveredIssues({
          organizationId,
          tenantId,
          runId: finalized,
          prBody: 'Issues: RUN-1',
          mergeSource: 'client-gh',
          dryRun: false,
        })

        const { completedAt } = await prisma.issue.findFirstOrThrow({
          where: { id: own },
          select: { completedAt: true },
        })
        expect(completedAt !== null).toBe(closes)
        expect(step?.detail).toContain(
          closes
            ? 'Moved to Done: RUN-1'
            : 'RUN-1 stays open: its last work was cancelled.'
        )
      }
    )

    it('retries 25 Runs at a time even when the oldest stay blocked', async () => {
      const own = await issue('done')
      const blocked = []
      for (let i = 0; i < 25; i++) blocked.push(await run(own, 'running'))
      const later = []
      for (let i = 0; i < 5; i++) later.push(await run(own))
      await prisma.run.updateMany({
        where: { tenantId, id: { in: blocked } },
        data: { updatedAt: at - 1n },
      })
      await sweepFinishedRuns()
      for (const id of later) expect((await stored(id)).result).toBeNull()
      await sweepFinishedRuns()
      for (const id of later)
        expect((await stored(id)).result).toBe('completed')
    })

    it('records unfinished Briefs only after a day of silence and respects named Issues', async () => {
      const own = await issue('done')
      const old = await run(own, 'running')
      const recent = await run(own, 'running')
      const waiting = await run(own, 'running')
      await stepNaming(waiting, await issue('in-progress'))
      for (const id of [old, recent, waiting]) {
        const last = at - (id === recent ? 23n : 25n) * 3600n
        await prisma.run.update({ where: { id }, data: { createdAt: last } })
        await prisma.execution.update({
          where: { id: `agex_${id}` },
          data: { createdAt: last, lastServerActivityAt: last },
        })
        await prisma.brief.create({
          data: {
            id: `brief_${id}`,
            tenantId,
            runId: id,
            key: 'next',
            title: 'Next',
            bodyMarkdown: 'Next',
            status: 'ready',
            scopePaths: [],
            forbiddenPaths: [],
            createdAt: last,
            updatedAt: last,
          },
        })
      }
      await sweepFinishedRuns()
      const closed = await prisma.run.findUniqueOrThrow({ where: { id: old } })
      expect(closed.result).toBe('completed')
      expect(closed.completionSummary).toContain(`brief_${old}`)
      for (const id of [recent, waiting]) {
        expect((await stored(id)).result).toBeNull()
        expect(
          (
            await prisma.execution.findUniqueOrThrow({
              where: { id: `agex_${id}` },
            })
          ).status
        ).toBe('running')
      }
    })

    it('closes each finished Run by D01 and says what holds the others', async () => {
      const done = await issue('done')
      const finished = await run(done)
      // Never ran and still `ready`: canceled without being moved.
      const neverRan = await run(done, null, { status: 'ready' })
      // Ran and still `ready`: needs no running root to be moved.
      const stillReady = await run(done, 'completed', { status: 'ready' })
      const busy = await run(done, 'running')
      const later = await run(done)
      const open = await issue('in-progress')
      await stepNaming(later, open)
      const briefed = await run(done)
      await prisma.brief.create({
        data: {
          id: `brief_${suffix}`,
          tenantId,
          runId: briefed,
          key: 'next',
          title: 'Next',
          bodyMarkdown: 'Next',
          status: 'ready',
          scopePaths: [],
          forbiddenPaths: [],
          createdAt: at,
          updatedAt: at,
        },
      })
      const dropped = await run(await issue('canceled'))

      const preview = await sweep(true)
      expect(preview.get(finished)).toMatchObject({ action: 'completed' })
      expect(await stored(finished)).toEqual({
        status: 'implementing',
        result: null,
      })

      const outcomes = await sweep()
      expect(await stored(finished)).toEqual({
        status: 'completed',
        result: 'completed',
      })
      expect(await stored(stillReady)).toEqual({
        status: 'completed',
        result: 'completed',
      })
      expect((await stored(neverRan)).result).toBe('canceled')
      expect((await stored(dropped)).result).toBe('canceled')
      expect(outcomes.get(busy)).toMatchObject({
        reason: 'session-running',
        ids: [`agex_${busy}`],
      })
      expect(outcomes.get(later)).toMatchObject({
        reason: 'issue-open',
        ids: ['RUN-7'],
      })
      expect(outcomes.get(briefed)).toMatchObject({ reason: 'brief-open' })
      for (const id of [busy, later, briefed])
        expect((await stored(id)).status).toBe('implementing')

      await prisma.workItemDevelopmentLink.create({
        data: {
          id: `link_${suffix}`,
          tenantId,
          runId: briefed,
          workItemId: done,
          kind: 'pull-request',
          state: 'merged',
          tier: 'closing',
          externalId: suffix,
          url: 'https://github.com/876/repo/pull/42',
          createdAt: at,
          updatedAt: at,
        },
      })
      expect((await sweep(true)).get(briefed)?.action).toBe('completed')
      expect((await stored(briefed)).status).toBe('implementing')
      expect((await sweep()).get(briefed)?.action).toBe('completed')
      const closed = await prisma.run.findUniqueOrThrow({
        where: { id: briefed },
      })
      expect(closed.completionSummary).toContain(`brief_${suffix}`)
    })

    it('closes Runs that only name the Issue once it closes, and names them', async () => {
      const own = await issue('done')
      const last = await issue('in-progress')
      const waiting = await run(own)
      await stepNaming(waiting, last)

      const updated = await issues.update(organizationId, last, {
        status: 'done',
      })

      expect(updated.data?.closedRuns).toEqual([
        { id: waiting, result: 'completed' },
      ])
      // Reopening the Issue leaves the Run closed.
      await issues.update(organizationId, last, { status: 'in-progress' })
      expect((await stored(waiting)).status).toBe('completed')
    })

    it('closes a Run when its last session ends', async () => {
      const own = await issue('done')
      const id = await run(own, 'running')
      expect(await closeRunsForIssuesSafely(organizationId, [own])).toEqual([])
      await prisma.execution.update({
        where: { id: `agex_${id}` },
        data: { status: 'completed' },
      })

      await closeRunsOfEndedSessionsSafely(tenantId, [`agex_${id}`])

      expect((await stored(id)).status).toBe('completed')
    })

    it('lets only the same person’s orchestrator complete another Run', async () => {
      const own = await issue('in-progress')
      const target = await run(own, 'completed', {
        status: 'verifying',
        createdByUserId: 'usr_owner',
      })
      const mine = await run(own, 'running', { createdByUserId: 'usr_owner' })
      const theirs = await run(own, 'running', { createdByUserId: 'usr_other' })
      const ask = (callerRun: string, requestUserId?: string) =>
        admitRunCompletion({
          requestUserId,
          organizationId,
          runId: target,
          finalizingExecutionId: `agex_${callerRun}`,
          callerIds: [`agex_${callerRun}`],
        })

      expect((await ask(theirs)).error?.code).toBe('projects/forbidden')
      await prisma.execution.update({
        where: { id: `agex_${mine}` },
        data: { role: 'implementer' },
      })
      expect((await ask(mine)).error?.code).toBe('projects/forbidden')
      await prisma.execution.update({
        where: { id: `agex_${mine}` },
        data: { role: 'orchestrator' },
      })
      // A shared Run’s creator does not stand in for the person asking.
      expect((await ask(mine, 'usr_other')).error?.code).toBe(
        'projects/forbidden'
      )
      const admitted = await ask(mine)
      expect(admitted.closedByExecutionId).toBe(`agex_${mine}`)

      await completeRun(
        organizationId,
        target,
        { result: 'partial', completionSummary: 'Closed after its sessions.' },
        null,
        false,
        undefined,
        true,
        admitted.closedByExecutionId
      )
      expect(
        await prisma.deliveryEvent.findFirst({
          where: { tenantId, runId: target, eventType: 'delivery.finalized' },
          select: { actorType: true, actorExecutionId: true },
        })
      ).toEqual({
        actorType: 'execution',
        actorExecutionId: `agex_${mine}`,
      })
    })
  }
)
