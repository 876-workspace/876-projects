import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createIssueFixture } from '../../../test/issue-fixture.js'
import { prisma, disconnectDb } from '../../../db/index.js'
import {
  createExecution,
  joinBriefAttempt,
} from '../delivery.execution-service.js'
import { createBrief } from '../delivery.plan-service.js'
import { getBriefContext } from '../delivery.context-service.js'
import {
  bindDelegationRuntime,
  updateDelegationRuntime,
} from '../delivery.runtime-service.js'
import { createExecutionReport } from '../delivery.report-service.js'
import * as agentSessionService from '../../agent-sessions/agent-session.service.js'
import { reconcile } from '../../agent-sessions/agent-session.repository.js'

const stamp = 1700000000n
const tenantId = 'delegation_lifecycle_test_tenant'
const organizationId = 'delegation_lifecycle_test_org'
const projectId = 'delegation_lifecycle_test_project'
const issueAId = 'delegation_lifecycle_test_issue_a'
const issueBId = 'delegation_lifecycle_test_issue_b'
const runAId = 'delegation_lifecycle_test_run_a'
const runBId = 'delegation_lifecycle_test_run_b'

describe.runIf(process.env.PROJECTS_DELIVERY_DB_TESTS === '1')(
  'agent delegation lifecycle database integration',
  () => {
    beforeAll(async () => {
      await prisma.tenant.deleteMany({ where: { id: tenantId } })
      await prisma.tenant.create({
        data: {
          id: tenantId,
          organizationId,
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
      await prisma.project.create({
        data: {
          id: projectId,
          tenantId,
          name: 'Delegation Lifecycle Test',
          key: 'DLGT',
          slug: 'dlgt',
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
      await createIssueFixture({
        data: {
          id: issueAId,
          tenantId,
          projectId,
          number: 1,
          identifier: 'DLGT-1',
          title: 'Parent Issue A',
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
      await createIssueFixture({
        data: {
          id: issueBId,
          tenantId,
          projectId,
          number: 2,
          identifier: 'DLGT-2',
          title: 'Child Issue B',
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
      await prisma.run.create({
        data: {
          id: runAId,
          tenantId,
          projectId,
          issueId: issueAId,
          number: 1,
          title: 'Run A',
          status: 'implementing',
          targets: [],
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
      await prisma.run.create({
        data: {
          id: runBId,
          tenantId,
          projectId,
          issueId: issueBId,
          number: 1,
          title: 'Run B',
          status: 'implementing',
          targets: [],
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
    })

    beforeAll(async () => {
      await prisma.machine.create({
        data: {
          id: 'machine-test',
          tenantId,
          label: 'machine-test',
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
    })

    afterAll(async () => {
      await prisma.tenant.deleteMany({ where: { id: tenantId } })
      await disconnectDb()
    })

    it('allows a child execution in Run B to have a parent in Run A and validates brief Run matching', async () => {
      const parentRes = await createExecution(organizationId, runAId, {
        role: 'orchestrator',
        status: 'running',
      })
      expect(parentRes.error).toBeNull()
      const parent = parentRes.data!

      // Child in Run B with parent in Run A succeeds with depth 1
      const childRes = await createExecution(organizationId, runBId, {
        role: 'implementer',
        parentExecutionId: parent.id,
        status: 'running',
      })
      expect(childRes.error).toBeNull()
      expect(childRes.data).toMatchObject({
        runId: runBId,
        parentExecutionId: parent.id,
      })
      const childRow = await prisma.execution.findUniqueOrThrow({
        where: { id: childRes.data!.id },
      })
      expect(childRow.delegationDepth).toBe(1)

      // Brief in Run B rejects execution creation against Run A with projects/execution-brief-run-mismatch
      const briefRes = await createBrief(organizationId, runBId, {
        key: 'cross-run-brief',
        title: 'Brief in Run B',
        bodyMarkdown: 'Implement Run B work.',
      })
      expect(briefRes.error).toBeNull()
      const briefB = briefRes.data!

      const mismatchRes = await createExecution(organizationId, runAId, {
        role: 'implementer',
        briefId: briefB.id,
        parentExecutionId: parent.id,
      })
      expect(mismatchRes.error?.code).toBe(
        'projects/execution-brief-run-mismatch'
      )
      expect(mismatchRes.error?.message).toBe(
        `Brief cross-run-brief belongs to Run ${runBId}, not Run ${runAId}. Omit runId to use the Brief's Run.`
      )
    })

    it('attaches idempotently when POST /delivery/agent-sessions is called twice with the same nativeRef and auto-creates a nativeRef parent', async () => {
      const first = await agentSessionService.start(organizationId, {
        title: 'Idempotent root session',
        projectKey: 'DLGT',
        nativeRef: 'codex:thr_idempotent_root',
      })
      expect(first.error).toBeNull()

      const second = await agentSessionService.start(organizationId, {
        title: 'Idempotent root session duplicate call',
        projectKey: 'DLGT',
        nativeRef: 'codex:thr_idempotent_root',
      })
      expect(second.error).toBeNull()
      expect(second.data!.session.id).toBe(first.data!.session.id)
      expect(second.data!.session.nativeRef).toBe('codex:thr_idempotent_root')

      // Child referencing a parent by nativeRef that has not registered yet auto-creates the open parent
      const childWithAutoParent = await agentSessionService.start(
        organizationId,
        {
          title: 'Subagent started before parent registered',
          projectKey: 'DLGT',
          nativeRef: 'claude-code:sess_parent_auto#sub1',
          parent: { nativeRef: 'claude-code:sess_parent_auto' },
        }
      )
      expect(childWithAutoParent.error).toBeNull()
      expect(childWithAutoParent.data!.session.depth).toBe(1)
      expect(childWithAutoParent.data!.session.parentId).toBeTruthy()

      const autoParentRow = await prisma.execution.findUniqueOrThrow({
        where: { id: childWithAutoParent.data!.session.parentId! },
      })
      expect(autoParentRow.nativeRef).toBe('claude-code:sess_parent_auto')
      expect(autoParentRow.delegationDepth).toBe(0)
    })

    it('starts a session on a Brief through the same attempt rules as the join endpoint', async () => {
      const author = await agentSessionService.start(organizationId, {
        title: 'Author of the session-start Brief',
        projectKey: 'DLGT',
        nativeRef: 'codex:thr_session_brief_author',
      })
      expect(author.error).toBeNull()
      const briefRes = await createBrief(organizationId, runBId, {
        key: 'session-start-brief',
        title: 'Brief joined at session start',
        bodyMarkdown: 'Work started from a hook with PROJECTS_BRIEF_ID.',
      })
      expect(briefRes.error).toBeNull()
      const brief = briefRes.data!

      const first = await agentSessionService.start(organizationId, {
        title: 'Delegated work',
        nativeRef: 'claude-code:sess_brief_worker_1',
        parent: { sessionId: author.data!.session.id },
        briefId: brief.id,
      })
      expect(first.error).toBeNull()
      expect(first.data!.session).toMatchObject({
        briefId: brief.id,
        attempt: 1,
        nativeRef: 'claude-code:sess_brief_worker_1',
        parentId: author.data!.session.id,
      })

      // Repeating the start for the same native session is idempotent.
      const again = await agentSessionService.start(organizationId, {
        title: 'Delegated work',
        nativeRef: 'claude-code:sess_brief_worker_1',
        briefId: brief.id,
      })
      expect(again.data!.session.id).toBe(first.data!.session.id)

      // A second worker on the same Brief becomes attempt 2 chained to the first.
      const second = await agentSessionService.start(organizationId, {
        title: 'Delegated work',
        nativeRef: 'claude-code:sess_brief_worker_2',
        parent: { sessionId: author.data!.session.id },
        briefId: brief.id,
      })
      expect(second.error).toBeNull()
      expect(second.data!.session.attempt).toBe(2)
      const secondRow = await prisma.execution.findUniqueOrThrow({
        where: { id: second.data!.session.id },
      })
      expect(secondRow.continuationOfExecutionId).toBe(first.data!.session.id)
    })

    it('supports three sequential Brief attempts with continuationOfExecutionId chaining and attempt numbers 1..3', async () => {
      const rootSession = await agentSessionService.start(organizationId, {
        title: 'Coordinator session for brief attempts',
        projectKey: 'DLGT',
        nativeRef: 'codex:thr_coord_attempts',
      })
      expect(rootSession.error).toBeNull()
      const rootId = rootSession.data!.session.id
      const coordRunId = rootSession.data!.session.runId

      const briefRes = await createBrief(organizationId, coordRunId, {
        key: 'three-attempts-brief',
        title: 'Three attempts brief',
        bodyMarkdown: 'Complete the task across retries.',
      })
      expect(briefRes.error).toBeNull()
      const briefId = briefRes.data!.id

      // Attempt 1: creates new execution and auto-transitions Brief from draft -> ready
      const att1 = await joinBriefAttempt(organizationId, briefId, {
        nativeRef: 'codex:thr_attempt_1',
        parent: { sessionId: rootId },
      })
      expect(att1.error).toBeNull()
      expect(att1.data).toMatchObject({
        attempt: 1,
        created: true,
        brief: { id: briefId, status: 'ready' },
      })
      const att1Id = att1.data!.execution.id

      // Idempotent re-join by the same open nativeRef returns attempt 1 with created: false
      const att1Repeat = await joinBriefAttempt(organizationId, briefId, {
        nativeRef: 'codex:thr_attempt_1',
      })
      expect(att1Repeat.error).toBeNull()
      expect(att1Repeat.data).toMatchObject({
        attempt: 1,
        created: false,
        execution: { id: att1Id },
      })

      // Rule 5: caller already on three-attempts-brief cannot join a different Brief
      const otherBriefRes = await createBrief(organizationId, coordRunId, {
        key: 'other-brief',
        title: 'Other brief',
        bodyMarkdown: 'Separate brief.',
      })
      expect(otherBriefRes.error).toBeNull()
      const conflict = await joinBriefAttempt(
        organizationId,
        otherBriefRes.data!.id,
        {
          sessionId: att1Id,
        }
      )
      expect(conflict.error?.code).toBe('projects/brief-attempt-conflict')
      expect(conflict.error?.message).toBe(
        'This session is already working on Brief three-attempts-brief, so it cannot join Brief other-brief. Finish the current Brief first, or start a separate worker.'
      )

      // End Attempt 1 as failed
      await agentSessionService.end(organizationId, att1Id, {
        outcome: 'failed',
        summary: 'Attempt 1 hit an error.',
        endReason: 'crashed',
      })

      // Attempt 2: chains continuationOfExecutionId to Attempt 1
      const att2 = await joinBriefAttempt(organizationId, briefId, {
        nativeRef: 'codex:thr_attempt_2',
        parent: { sessionId: rootId },
        continuationNote: 'Retry after fixing crash.',
      })
      expect(att2.error).toBeNull()
      expect(att2.data).toMatchObject({
        attempt: 2,
        created: true,
        execution: {
          continuationOfExecutionId: att1Id,
          continuationNote: 'Retry after fixing crash.',
        },
      })
      const att2Id = att2.data!.execution.id

      // End Attempt 2 as failed
      await agentSessionService.end(organizationId, att2Id, {
        outcome: 'failed',
        summary: 'Attempt 2 timed out.',
        endReason: 'timed-out',
      })

      // Attempt 3: start an unattached root session first, then join Brief (Rule 4 supersede root into attempt)
      const preStarted = await agentSessionService.start(organizationId, {
        title: 'Worker started before brief join',
        projectKey: 'DLGT',
        nativeRef: 'codex:thr_attempt_3',
      })
      expect(preStarted.error).toBeNull()
      const preStartedRootId = preStarted.data!.session.id

      const att3 = await joinBriefAttempt(organizationId, briefId, {
        sessionId: preStartedRootId,
        parent: { sessionId: rootId },
        continuationNote: 'Third and final pass.',
      })
      expect(att3.error).toBeNull()
      expect(att3.data).toMatchObject({
        attempt: 3,
        created: true,
        execution: {
          runId: coordRunId,
          briefId,
          parentExecutionId: rootId,
          nativeRef: 'codex:thr_attempt_3',
          continuationOfExecutionId: att2Id,
          continuationNote: 'Third and final pass.',
        },
      })
      const att3Id = att3.data!.execution.id
      const supersededRoot = await prisma.execution.findUniqueOrThrow({
        where: { id: preStartedRootId },
      })
      expect(supersededRoot.nativeRef).toBeNull()
      expect(supersededRoot.sessionOutcome).toBe('cancelled')

      // projects_context returns all 3 attempts ordered 1..3
      const ctx = await getBriefContext(organizationId, briefId)
      expect(ctx.error).toBeNull()
      expect(ctx.data!.attempts.map((a) => a.attempt)).toEqual([1, 2, 3])
      expect(ctx.data!.attempts.map((a) => a.executionId)).toEqual([
        att1Id,
        att2Id,
        att3Id,
      ])
      expect(ctx.data!.attempts[1]?.continuationNote).toBe(
        'Retry after fixing crash.'
      )
      expect(ctx.data!.attempts[2]?.continuationNote).toBe(
        'Third and final pass.'
      )

      // End Attempt 3 and mark Brief completed; joining a completed Brief returns projects/brief-closed
      await agentSessionService.end(organizationId, att3Id, {
        outcome: 'completed',
        summary: 'Attempt 3 succeeded.',
        endReason: 'completed',
      })
      await prisma.brief.update({
        where: { id: briefId },
        data: { status: 'completed' },
      })
      const closedJoin = await joinBriefAttempt(organizationId, briefId, {
        nativeRef: 'codex:thr_attempt_4',
      })
      expect(closedJoin.error?.code).toBe('projects/brief-closed')
      expect(closedJoin.error?.message).toBe(
        'Brief three-attempts-brief is closed. Create a new Brief if the assignment changed, or reopen this one.'
      )
    })

    it('reconciles a 10-minute-old heartbeat to lost with a server recovery report and finalizes a 120s terminal binding', async () => {
      const nowSec = 1_800_000_000n

      const lostExecRes = await createExecution(organizationId, runAId, {
        role: 'implementer',
        status: 'running',
        startedAt: Number(nowSec - 700n),
      })
      expect(lostExecRes.error).toBeNull()
      const lostExecId = lostExecRes.data!.id

      const bindLost = await bindDelegationRuntime(organizationId, lostExecId, {
        provider: 'daemon',
        authority: 'observed',
        pid: 9001,
        machineId: 'machine-test',
      })
      expect(bindLost.error).toBeNull()

      const runLost = await updateDelegationRuntime(
        organizationId,
        lostExecId,
        {
          runtimeStatus: 'running',
          heartbeat: true,
        }
      )
      expect(runLost.error).toBeNull()

      // Age the heartbeat to 10 minutes + 5 seconds ago
      await prisma.executionRuntimeBinding.update({
        where: { executionId: lostExecId },
        data: {
          heartbeatAt: nowSec - 605n,
          runtimeUpdatedAt: nowSec - 605n,
        },
      })

      // Also create an execution whose binding has been terminal (exited) for >= 120s
      const termExecRes = await createExecution(organizationId, runAId, {
        role: 'implementer',
        status: 'running',
        startedAt: Number(nowSec - 300n),
      })
      expect(termExecRes.error).toBeNull()
      const termExecId = termExecRes.data!.id

      await bindDelegationRuntime(organizationId, termExecId, {
        provider: 'daemon',
        authority: 'projects',
        pid: 9002,
        machineId: 'machine-test',
      })
      await updateDelegationRuntime(organizationId, termExecId, {
        runtimeStatus: 'exited',
        exitCode: 137,
        signal: 'SIGKILL',
        endReason: 'max-runtime',
        endDetail: 'Exceeded max runtime.',
      })
      await prisma.executionRuntimeBinding.update({
        where: { executionId: termExecId },
        data: {
          runtimeUpdatedAt: nowSec - 125n,
        },
      })

      // Reject transition out of terminal state
      const afterTerminal = await updateDelegationRuntime(
        organizationId,
        termExecId,
        {
          runtimeStatus: 'running',
        }
      )
      expect(afterTerminal.error?.code).toBe('projects/runtime-status-terminal')

      // Run reconcile
      const reconciledIds = await prisma.$transaction((tx) =>
        reconcile(tx, tenantId, nowSec)
      )
      expect(reconciledIds).toEqual(
        expect.arrayContaining([lostExecId, termExecId])
      )

      const lostExecAfter = await prisma.execution.findUniqueOrThrow({
        where: { id: lostExecId },
        include: { runtimeBinding: true, reports: true },
      })
      expect(lostExecAfter.status).toBe('failed')
      expect(lostExecAfter.sessionOutcome).toBe('failed')
      expect(lostExecAfter.finishedAt).toBe(nowSec)
      expect(lostExecAfter.runtimeBinding?.runtimeStatus).toBe('lost')
      expect(lostExecAfter.reports).toHaveLength(1)
      expect(lostExecAfter.reports[0]).toMatchObject({
        kind: 'recovery',
        status: 'partial',
        result: 'failed',
        sourceRef: `server:recovery:${lostExecId}`,
        title: 'Recovery report (synthetic): process lost',
      })

      const termExecAfter = await prisma.execution.findUniqueOrThrow({
        where: { id: termExecId },
        include: { runtimeBinding: true, reports: true },
      })
      expect(termExecAfter.status).toBe('failed')
      expect(termExecAfter.sessionOutcome).toBe('failed')
      expect(termExecAfter.finishedAt).toBe(nowSec)
      expect(termExecAfter.reports).toHaveLength(1)
      expect(termExecAfter.reports[0]).toMatchObject({
        kind: 'recovery',
        status: 'partial',
        result: 'failed',
        sourceRef: `server:recovery:${termExecId}`,
        title: 'Recovery report (synthetic): worker ended without a report',
      })
    })

    it('accepts a recovery report from non-worker credentials idempotently by sourceRef', async () => {
      const execRes = await createExecution(organizationId, runAId, {
        role: 'implementer',
        status: 'running',
      })
      expect(execRes.error).toBeNull()
      const execId = execRes.data!.id

      const first = await createExecutionReport(organizationId, execId, {
        kind: 'recovery',
        status: 'partial',
        result: 'failed',
        title: 'Recovery report (synthetic): exited with code 1',
        summary: 'Daemon observed worker exit without report.',
        bodyMarkdown:
          '## Exit\nExited 1\n\n## Changes\nNone\n\n## Checks\nNone\n\n## Next action\nRetry',
        sourceRef: `daemon:recovery:${execId}`,
      })
      expect(first.error).toBeNull()
      expect(first.data?.kind).toBe('recovery')

      const second = await createExecutionReport(organizationId, execId, {
        kind: 'recovery',
        status: 'partial',
        result: 'failed',
        title: 'Recovery report (synthetic): exited with code 1',
        summary: 'Daemon observed worker exit without report (retry).',
        bodyMarkdown:
          '## Exit\nExited 1\n\n## Changes\nNone\n\n## Checks\nNone\n\n## Next action\nRetry',
        sourceRef: `daemon:recovery:${execId}`,
      })
      expect(second.error).toBeNull()
      expect(second.data?.id).toBe(first.data?.id)
    })
  }
)
