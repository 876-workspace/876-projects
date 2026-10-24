import { createIssueFixture } from '../../../test/issue-fixture.js'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { Prisma } from '../../../db/generated/prisma/client.js'
import { buildActiveWorkQuery } from '../delivery.active-repository.js'
import { prisma, disconnectDb } from '../../../db/index.js'
import { listActiveWork } from '../delivery.active-service.js'
import { listActiveDeliveryScopes } from '../delivery.active-scope-service.js'
const stamp = 1700000000n
const tenantId = 'active_db_test_tenant'
const org = 'active_db_test_org'
const projectId = 'active_db_test_project'
let nextIssue = 0

// Enabled only by the guarded loopback configuration. Fixtures never touch a
// tenant other than the two explicitly created by this suite.
describe.runIf(process.env.PROJECTS_DELIVERY_DB_TESTS === '1')(
  'active work database semantics',
  () => {
    beforeAll(async () => {
      for (const [id, organizationId] of [
        [tenantId, org],
        ['active_db_other_tenant', 'active_db_other_org'],
      ]) {
        await prisma.tenant.create({
          data: { id, organizationId, createdAt: stamp, updatedAt: stamp },
        })
      }
      await prisma.project.create({
        data: {
          id: projectId,
          tenantId,
          name: 'Active test',
          key: 'ACTTEST',
          slug: 'active-test',
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
      await prisma.workflowState.create({
        data: {
          id: 'active_started_state',
          tenantId,
          key: 'active-started',
          name: 'Started',
          category: 'started',
          color: '#2563eb',
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
    })
    beforeEach(async () => {
      await prisma.deliveryEvent.deleteMany({ where: { tenantId } })
      await prisma.issue.deleteMany({ where: { tenantId } })
      await prisma.harnessSession.deleteMany({ where: { tenantId } })
      await prisma.milestone.deleteMany({ where: { tenantId } })
      await prisma.cycle.deleteMany({ where: { tenantId } })
      nextIssue = 0
    })
    afterAll(async () => {
      await prisma.tenant.deleteMany({
        where: { id: { in: [tenantId, 'active_db_other_tenant'] } },
      })
      await disconnectDb()
    })
    async function issue(
      started = false,
      planning: { milestoneId?: string; cycleId?: string } = {}
    ) {
      const number = ++nextIssue
      return createIssueFixture({
        data: {
          id: `active_issue_${number}`,
          tenantId,
          projectId,
          number,
          identifier: `ACTTEST-${number}`,
          title: `Issue ${number}`,
          status: started ? 'in-progress' : 'todo',
          workflowStateId: started ? 'active_started_state' : null,
          milestoneId: planning.milestoneId,
          cycleId: planning.cycleId,
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
    }
    async function run(issueId: string, status = 'implementing', number = 1) {
      return prisma.run.create({
        data: {
          id: `active_run_${issueId}_${number}`,
          tenantId,
          projectId,
          issueId,
          number,
          title: 'Active attempt',
          status,
          workingBranch: 'feature/active-test',
          targets: [],
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
    }
    async function execution(
      runId: string,
      id = 'active_execution',
      status = 'running',
      role = 'implementer'
    ) {
      return prisma.execution.create({
        data: {
          id,
          tenantId,
          runId,
          role,
          status,
          modelKey: 'unknown-future-model',
          rawModelIdentifier: 'Future Model',
          harnessKey: 'codex-cli',
          routeKey: 'native',
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
    }
    async function renewLease(executionId: string) {
      const current = BigInt(Math.floor(Date.now() / 1000))
      const session = await prisma.harnessSession.create({
        data: {
          id: `lease_${executionId}`,
          tenantId,
          projectId,
          status: 'active',
          startedAt: current,
          lastSeenAt: current,
          createdAt: current,
          updatedAt: current,
          metadata: {
            presenceMode: 'process-lease',
            leaseObservedAt: Number(current),
            leaseExecutionId: executionId,
          },
        },
      })
      await prisma.execution.update({
        where: { id: executionId },
        data: { harnessSessionId: session.id, updatedAt: current },
      })
    }
    it('counts only the highest numbered attempt for the selected run', async () => {
      const owner = await issue()
      const currentRun = await run(owner.id)
      await prisma.runTask.createMany({
        data: [
          {
            id: 'active_attempt_task',
            tenantId,
            projectId,
            issueId: owner.id,
            title: 'Retried task',
            status: 'completed',
            createdAt: stamp,
            updatedAt: stamp,
          },
          {
            id: 'active_unrelated_task',
            tenantId,
            projectId,
            issueId: owner.id,
            title: 'Issue-only task',
            status: 'pending',
            createdAt: stamp,
            updatedAt: stamp,
          },
        ],
      })
      await prisma.runTaskAttempt.createMany({
        data: [
          {
            id: 'z_attempt_first',
            tenantId,
            taskId: 'active_attempt_task',
            runId: currentRun.id,
            attemptNumber: 1,
            status: 'completed',
            createdAt: stamp,
            updatedAt: stamp,
          },
          {
            id: 'a_attempt_retry',
            tenantId,
            taskId: 'active_attempt_task',
            runId: currentRun.id,
            attemptNumber: 2,
            status: 'failed',
            createdAt: stamp,
            updatedAt: stamp,
          },
        ],
      })
      const result = await listActiveWork(org, {})
      expect(result.error).toBeNull()
      expect(result.data?.items[0].taskCounts).toMatchObject({
        total: 1,
        failed: 1,
        completed: 0,
        pending: 0,
      })
    })

    it('prioritizes running over queued and implementing with deterministic activity', async () => {
      const plain = await run((await issue()).id)
      const queued = await run((await issue()).id)
      const running = await run((await issue()).id, 'planning')
      await execution(queued.id, 'active_queued', 'queued')
      await execution(running.id, 'active_running')
      await renewLease('active_running')
      const result = await listActiveWork(org, { limit: 25 })
      expect(result.data?.items.map((item) => item.run?.id)).toEqual([
        running.id,
        queued.id,
        plain.id,
      ])
    })
    it('surfaces an old Run with fresh attributed server activity without inventing Live', async () => {
      const current = BigInt(Math.floor(Date.now() / 1000))
      const attempt = await run((await issue()).id)
      const agent = await execution(attempt.id, 'active_server_activity')
      await prisma.execution.update({
        where: { id: agent.id },
        data: { lastServerActivityAt: current },
      })
      const result = await listActiveDeliveryScopes(org)
      expect(result.data?.items).toMatchObject([
        {
          lifecycle: { state: 'needs-attention' },
          presence: { liveAgentCount: 0 },
          executions: [
            {
              id: agent.id,
              lastServerActivityAt: Number(current),
              presence: { state: 'recent', basis: 'activity' },
            },
          ],
        },
      ])
      expect(result.data?.items[0].clocks?.lastMeaningfulActivityAt).toBe(
        Number(stamp)
      )
      expect(
        (await listActiveWork(org, { liveOnly: true })).data?.items
      ).toEqual([])
    })
    it('returns only fresh running executions for live-only reads', async () => {
      const oldIssue = await issue()
      const oldRun = await run(oldIssue.id)
      await execution(oldRun.id, 'active_old_running')

      const liveIssue = await issue()
      const liveRun = await run(liveIssue.id)
      const current = BigInt(Math.floor(Date.now() / 1000))
      await execution(liveRun.id, 'active_fresh_running')
      await renewLease('active_fresh_running')
      await prisma.execution.update({
        where: { id: 'active_fresh_running' },
        data: { updatedAt: current },
      })

      const result = await listActiveWork(org, { liveOnly: true })
      expect(result.data?.items.map((item) => item.run?.id)).toEqual([
        liveRun.id,
      ])
      expect(result.data?.items[0]?.presence).toMatchObject({ state: 'live' })
    })
    it('returns bounded Milestone and Cycle context and nulls for unassigned Issues', async () => {
      await prisma.milestone.create({
        data: {
          id: 'active_milestone',
          tenantId,
          projectId,
          key: 'milestone-workspace',
          name: 'Milestone Workspace',
          status: 'active',
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
      await prisma.cycle.create({
        data: {
          id: 'active_cycle',
          tenantId,
          projectId,
          number: 42,
          name: 'October Delivery',
          startsAt: stamp,
          endsAt: stamp + 604800n,
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
      const assigned = await issue(false, {
        milestoneId: 'active_milestone',
        cycleId: 'active_cycle',
      })
      const assignedRun = await run(assigned.id)
      const unassigned = await issue(false)
      await run(unassigned.id)

      const result = await listActiveWork(org, {})
      expect(result.data?.items).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            issue: expect.objectContaining({ id: assigned.id }),
            milestone: {
              id: 'active_milestone',
              key: 'milestone-workspace',
              name: 'Milestone Workspace',
              summary: null,
              status: 'active',
            },
            cycle: {
              id: 'active_cycle',
              number: 42,
              name: 'October Delivery',
              startsAt: Number(stamp),
              endsAt: Number(stamp + 604800n),
            },
          }),
          expect.objectContaining({
            issue: expect.objectContaining({ id: unassigned.id }),
            milestone: null,
            cycle: null,
          }),
        ])
      )
      expect(
        result.data?.items.find((item) => item.run?.id === assignedRun.id)
      ).toBeDefined()
      expect(
        (
          await listActiveWork(org, { milestoneId: 'active_milestone' })
        ).data?.items.map((item) => item.issue.id)
      ).toEqual([assigned.id])
      expect(
        (
          await listActiveWork(org, { cycleId: 'active_cycle' })
        ).data?.items.map((item) => item.issue.id)
      ).toEqual([assigned.id])
    })
    it('keeps an active Milestone stable between consecutive Issue Runs', async () => {
      await prisma.milestone.create({
        data: {
          id: 'active_continuity_milestone',
          tenantId,
          projectId,
          key: 'continuity',
          name: 'Delivery continuity',
          status: 'active',
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
      const completedIssue = await issue(false, {
        milestoneId: 'active_continuity_milestone',
      })
      const nextIssue = await issue(false, {
        milestoneId: 'active_continuity_milestone',
      })
      await prisma.issue.update({
        where: { id: completedIssue.id },
        data: {
          completedAt: BigInt(Math.floor(Date.now() / 1000)),
          updatedAt: BigInt(Math.floor(Date.now() / 1000)),
        },
      })

      const betweenRuns = await listActiveDeliveryScopes(org)
      expect(betweenRuns.data?.items).toMatchObject([
        {
          scope: { kind: 'milestone', id: 'active_continuity_milestone' },
          deliveryState: 'waiting',
          presence: { liveAgentCount: 0, liveRunCount: 0 },
          progress: { issueTotal: 2, issueCompleted: 1, percent: 50 },
          currentWork: [],
          lastCompletedIssue: { id: completedIssue.id },
          nextIssue: { id: nextIssue.id },
        },
      ])

      const nextRun = await run(nextIssue.id)
      const now = BigInt(Math.floor(Date.now() / 1000))
      await prisma.run.update({
        where: { id: nextRun.id },
        data: { updatedAt: now },
      })
      const worker = await execution(nextRun.id, 'active_continuity_worker')
      await renewLease(worker.id)
      await prisma.execution.update({
        where: { id: worker.id },
        data: { updatedAt: now },
      })

      const resumed = await listActiveDeliveryScopes(org)
      expect(resumed.data?.items).toMatchObject([
        {
          scope: { kind: 'milestone', id: 'active_continuity_milestone' },
          deliveryState: 'active',
          presence: { state: 'live', liveAgentCount: 1, liveRunCount: 1 },
          currentWork: [{ issue: { id: nextIssue.id } }],
        },
      ])
    })
    it('returns coherent workers, root orchestrator, current step and latest report/activity without bodies', async () => {
      const parent = await issue()
      const attempt = await run(parent.id)
      await execution(
        attempt.id,
        'active_orchestrator',
        'running',
        'orchestrator'
      )
      await execution(attempt.id, 'active_worker')
      await prisma.execution.update({
        where: { id: 'active_worker' },
        data: {
          modelProviderKey: 'openai',
          modelKey: 'gpt-6-luna',
          rawModelIdentifier: 'GPT-6.1 Luna',
          reasoningEffort: 'medium',
          rawReasoningEffort: 'low',
        },
      })
      await prisma.runStep.create({
        data: {
          id: 'active_step',
          tenantId,
          runId: attempt.id,
          key: 'implement',
          title: 'Implement API',
          status: 'running',
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
      await prisma.executionReport.create({
        data: {
          id: 'active_report',
          tenantId,
          executionId: 'active_worker',
          sequence: 1,
          kind: 'implementation',
          status: 'partial',
          title: 'Progress',
          bodyMarkdown: 'PRIVATE BODY',
          submittedAt: stamp,
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
      await prisma.deliveryEvent.create({
        data: {
          id: 'active_event',
          tenantId,
          projectId,
          issueId: parent.id,
          runId: attempt.id,
          executionId: 'active_worker',
          subjectType: 'execution',
          subjectId: 'active_worker',
          eventType: 'execution.started',
          actorType: 'system',
          occurredAt: stamp + 120n,
          createdAt: stamp + 120n,
        },
      })
      const result = await listActiveWork(org, { limit: 1 })
      const item = result.data?.items[0]
      expect(item).toMatchObject({
        branch: 'feature/active-test',
        orchestrator: { id: 'active_orchestrator' },
        currentStep: { id: 'active_step' },
        latestActivity: { type: 'execution.started', at: Number(stamp + 120n) },
      })
      expect(item?.activeExecutions.map((x) => x.id)).toEqual([
        'active_orchestrator',
        'active_worker',
      ])
      expect(item?.activeExecutions[1]).toMatchObject({
        reportStatus: 'partial',
        lastActivityAt: Number(stamp + 120n),
        modelProviderKey: 'openai',
        modelKey: 'gpt-6-luna',
        rawModelIdentifier: 'GPT-6.1 Luna',
        reasoningEffort: 'medium',
        rawReasoningEffort: 'low',
      })
      expect(JSON.stringify(item)).not.toContain('PRIVATE BODY')
    })
    it.each(['verifying', 'blocked', 'planning', 'ready'])(
      'keeps a %s run active without workers',
      async (status) => {
        const attempt = await run((await issue()).id, status)
        const result = await listActiveWork(org, {})
        expect(result.data?.items[0]).toMatchObject({
          run: { id: attempt.id, status },
          blocked: status === 'blocked',
          activeExecutions: [],
        })
      }
    )
    it('removes completed workers when their proposed run has no remaining active work', async () => {
      const attempt = await run((await issue()).id, 'proposed')
      const worker = await execution(attempt.id)
      expect((await listActiveWork(org, {})).data?.items).toHaveLength(1)
      await prisma.execution.update({
        where: { id: worker.id },
        data: { status: 'completed' },
      })
      expect((await listActiveWork(org, {})).data?.items).toEqual([])
    })
    it.each(['completed', 'canceled', 'failed'])(
      'excludes terminal %s runs even with stale active executions',
      async (status) => {
        const attempt = await run((await issue()).id, status)
        await execution(attempt.id)
        expect((await listActiveWork(org, {})).data?.items).toEqual([])
      }
    )
    it('includes workflow-started issues without a run and excludes soft-deleted work', async () => {
      const started = await issue(true)
      const deleted = await issue(true)
      await prisma.issue.update({
        where: { id: deleted.id },
        data: { deletedAt: stamp },
      })
      expect((await listActiveWork(org, {})).data?.items).toMatchObject([
        { issue: { id: started.id }, run: null, orchestrator: null },
      ])
      expect(
        (await listActiveWork(org, { liveOnly: true })).data?.items
      ).toEqual([])
    })
    it.each(['completed', 'canceled'])(
      'keeps a Started Issue with a %s historical Run broad-only',
      async (status) => {
        const started = await issue(true)
        await run(started.id, status)

        expect((await listActiveWork(org, {})).data?.items).toMatchObject([
          { issue: { id: started.id }, run: null, orchestrator: null },
        ])
        expect(
          (await listActiveWork(org, { liveOnly: true })).data?.items
        ).toEqual([])
      }
    )
    it('chooses one best run per issue rather than duplicating issue rows', async () => {
      const parent = await issue()
      await run(parent.id, 'implementing', 1)
      const latest = await run(parent.id, 'verifying', 2)
      await execution(latest.id)
      const result = await listActiveWork(org, {})
      expect(result.data?.items).toHaveLength(1)
      expect(result.data?.items[0].run?.id).toBe(latest.id)
    })
    it('filters project/assignee and pages by issue id, scoped to tenant', async () => {
      const first = await issue()
      const second = await issue()
      await run(first.id)
      await run(second.id)
      await prisma.issue.update({
        where: { id: second.id },
        data: { assigneeUserId: 'user_2' },
      })
      const page = await listActiveWork(org, { projectId, limit: 1 })
      expect(page.data?.hasMore).toBe(true)
      const next = await listActiveWork(org, {
        projectId,
        limit: 1,
        startingAfter: first.id,
      })
      expect(next.data?.items.map((x) => x.issue.id)).toEqual([second.id])
      expect(
        (await listActiveWork(org, { assigneeUserId: 'user_2' })).data?.items
      ).toMatchObject([{ issue: { id: second.id } }])
      expect(
        (await listActiveWork('active_db_other_org', {})).data?.items
      ).toEqual([])
    })
    it('measures the selected-page query on 5000 deterministic active issues', async () => {
      const state = await prisma.workflowState.findFirstOrThrow({
        where: { tenantId, key: 'todo' },
      })
      const rows = Array.from({ length: 5000 }, (_, index) => ({
        id: `active_perf_issue_${index}`,
        tenantId,
        workflowStateId: state.id,
        projectId,
        number: index + 1,
        identifier: `ACTTEST-${index + 1}`,
        title: 'Measured active work',
        createdAt: stamp,
        updatedAt: stamp,
      }))
      await prisma.issue.createMany({ data: rows })
      await prisma.run.createMany({
        data: rows.map((row) => ({
          id: `active_perf_run_${row.number}`,
          tenantId,
          projectId,
          issueId: row.id,
          number: 1,
          title: 'Measured attempt',
          status: 'implementing',
          targets: [],
          createdAt: stamp,
          updatedAt: stamp,
        })),
      })
      // The query measures a performance invariant on deterministic data;
      // freshly bulk-loaded rows leave the planner statistics stale, and the
      // unanalyzed plan degrades catastrophically. Production tables always
      // carry material statistics, so refresh them before measuring.
      await prisma.$executeRawUnsafe('ANALYZE projects_issues')
      await prisma.$executeRawUnsafe('ANALYZE projects_runs')
      const plans = await prisma.$queryRaw<
        {
          'QUERY PLAN': {
            'Execution Time': number
            'Planning Time': number
            Plan: { 'Actual Rows': number }
          }[]
        }[]
      >(Prisma.sql`
      EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${buildActiveWorkQuery(tenantId, { limit: 25 })}
    `)
      const plan = plans[0]['QUERY PLAN'][0]
      expect(plan.Plan['Actual Rows']).toBe(26)
      expect(Number.isFinite(plan['Execution Time'])).toBe(true)
      console.info(
        'Active Work EXPLAIN fixture',
        JSON.stringify({
          activeIssues: 5000,
          returnedRows: plan.Plan['Actual Rows'],
          planningMs: plan['Planning Time'],
          executionMs: plan['Execution Time'],
        })
      )
      const livePlans = await prisma.$queryRaw<
        {
          'QUERY PLAN': {
            'Execution Time': number
            Plan: { 'Actual Rows': number }
          }[]
        }[]
      >(Prisma.sql`
        EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${buildActiveWorkQuery(tenantId, { limit: 5, liveView: true })}
      `)
      expect(livePlans[0]['QUERY PLAN'][0].Plan['Actual Rows']).toBe(0)
      console.info(
        'Live View EXPLAIN fixture',
        JSON.stringify(livePlans[0]['QUERY PLAN'][0]['Execution Time'])
      )
      const durations: number[] = []
      await execution('active_perf_run_5000', 'active_perf_execution')
      await renewLease('active_perf_execution')
      // Warm the connection, catalogue and projection caches: the acceptance
      // measures steady-state Live-view latency, not first-call cold start.
      await listActiveDeliveryScopes(org, { limit: 5 })
      for (let sample = 0; sample < 10; sample++) {
        const start = performance.now()
        const result = await listActiveDeliveryScopes(org, { limit: 5 })
        expect(result.error).toBeNull()
        expect(result.data?.items).toHaveLength(1)
        expect(result.data?.items[0].lifecycle?.state).toBe('live')
        expect(
          Buffer.byteLength(JSON.stringify(result.data))
        ).toBeLessThanOrEqual(40 * 1024)
        durations.push(performance.now() - start)
      }
      const p95 = durations.sort((a, b) => a - b)[9]
      console.info(
        'Live View p95 fixture',
        JSON.stringify({ nonterminalRuns: 5000, p95Ms: p95 })
      )
      expect(p95).toBeLessThanOrEqual(150)
    }, 30000)
    it('hides old nonterminal work from Home and retains it in attention', async () => {
      const attempt = await run((await issue()).id)
      await execution(attempt.id)
      expect((await listActiveDeliveryScopes(org)).data?.items).toEqual([])
      expect(
        (await listActiveDeliveryScopes(org, { includeAttention: true })).data
          ?.items
      ).toMatchObject([
        {
          lifecycle: { state: 'needs-attention' },
          currentWork: [{ run: { id: attempt.id } }],
        },
      ])
    })
    it.each([1, 2])(
      'groups a Milestone with %s Issues at the smallest meaningful scope',
      async (count) => {
        const current = BigInt(Math.floor(Date.now() / 1000))
        await prisma.milestone.create({
          data: {
            id: 'grouped_milestone',
            tenantId,
            projectId,
            key: 'grouped',
            name: 'Grouped delivery',
            status: 'active',
            createdAt: current,
            updatedAt: current,
          },
        })
        for (let index = 0; index < count; index++) {
          const owner = await issue(false, { milestoneId: 'grouped_milestone' })
          const attempt = await run(owner.id)
          await prisma.run.update({
            where: { id: attempt.id },
            data: { updatedAt: current },
          })
        }
        const scopes = (await listActiveDeliveryScopes(org)).data!.items
        expect(scopes).toHaveLength(1)
        expect(scopes[0].scope.kind).toBe(count === 1 ? 'issue' : 'milestone')
        expect(scopes[0].currentWork).toHaveLength(count)
        if (count === 1)
          expect(scopes[0].milestoneBreadcrumb?.title).toBe('Grouped delivery')
      }
    )
    it('surfaces recent development links without an execution only in attention', async () => {
      const owner = await issue()
      const current = BigInt(Math.floor(Date.now() / 1000))
      await prisma.workItemDevelopmentLink.create({
        data: {
          id: 'untracked_branch',
          tenantId,
          workItemId: owner.id,
          kind: 'branch',
          url: 'https://example.test/branch/live',
          externalId: 'live',
          createdAt: current,
          updatedAt: current,
        },
      })
      expect((await listActiveDeliveryScopes(org)).data?.items).toEqual([])
      expect(
        (await listActiveDeliveryScopes(org, { includeAttention: true })).data
          ?.items
      ).toMatchObject([
        {
          lifecycle: {
            state: 'needs-attention',
            reason: 'Delivery activity without an execution record',
          },
        },
      ])
    })
    it('retains a recently completed Run only during completion grace', async () => {
      const current = BigInt(Math.floor(Date.now() / 1000))
      const attempt = await run((await issue()).id, 'completed')
      await prisma.run.update({
        where: { id: attempt.id },
        data: { completedAt: current, updatedAt: current, result: 'completed' },
      })
      expect((await listActiveDeliveryScopes(org)).data?.items).toMatchObject([
        { lifecycle: { state: 'completed-recently' } },
      ])
      await prisma.run.update({
        where: { id: attempt.id },
        data: { completedAt: current - 18001n, updatedAt: current - 18001n },
      })
      expect((await listActiveDeliveryScopes(org)).data?.items).toEqual([])
    })
    it('keeps a bounded declared wait visible without manufacturing a live worker', async () => {
      const current = BigInt(Math.floor(Date.now() / 1000))
      const attempt = await run((await issue()).id)
      await prisma.run.update({
        where: { id: attempt.id },
        data: {
          waitReason: 'Waiting on CI',
          waitExpectedUntil: current + 2400n,
        },
      })
      expect((await listActiveDeliveryScopes(org)).data?.items).toMatchObject([
        {
          lifecycle: { state: 'waiting', reason: 'Waiting on CI' },
          presence: { liveAgentCount: 0 },
        },
      ])
    })
  }
)
