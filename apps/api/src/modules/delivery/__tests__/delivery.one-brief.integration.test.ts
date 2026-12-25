import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { prisma, disconnectDb } from '../../../db/index.js'
import { generateId } from '../../../platform/ids.js'
import { createIssueFixture } from '../../../test/issue-fixture.js'
import * as runs from '../delivery.service.js'
import * as planService from '../delivery.plan-service.js'
import * as phaseService from '../delivery.phase-service.js'
import * as executionService from '../delivery.execution-service.js'
import * as managedDelegationService from '../delivery.managed-delegation-service.js'
import * as delegationService from '../delivery.delegation-service.js'
import { authorizeWorkerRequest } from '../delivery.worker-authorization.js'
import {
  getBriefContext,
  getRunContext,
  getRunHandoff,
} from '../delivery.context-service.js'
import { importPlanningFolder } from '../delivery.plan-import.js'
import * as plansService from '../../plans/plans.service.js'
import * as planPhasesService from '../../plans/plan-phases.service.js'

vi.mock('../../../db/index.js', async (importOriginal) => {
  const url = process.env.PROJECTS_DATABASE_URL
  const schema = url && new URL(url).searchParams.get('schema')
  if (!url || !schema) return importOriginal()
  const [{ PrismaPg }, { Pool }, { PrismaClient }] = await Promise.all([
    import('@prisma/adapter-pg'),
    import('pg'),
    import('../../../db/generated/prisma/client.js'),
  ])
  const pool = new Pool({
    connectionString: url,
    options: `-c search_path=${schema}`,
  })
  const prisma = new PrismaClient({ adapter: new PrismaPg(pool, { schema }) })
  return {
    prisma,
    disconnectDb: async () => {
      await prisma.$disconnect()
      await pool.end()
    },
  }
})

function ok<T>(result: { data: T | null; error: unknown }): NonNullable<T> {
  expect(result.error).toBeNull()
  if (result.error !== null || result.data === null || result.data === undefined) {
    throw new Error(`Expected ok result, got: ${JSON.stringify(result.error)}`)
  }
  return result.data
}

describe.runIf(process.env.PROJECTS_DELIVERY_DB_TESTS === '1')(
  'Phase 5: One Brief per phase database invariants (real Postgres)',
  () => {
    const stamp = 1700000000n
    let tenantAId: string
    let orgA: string
    let projectAId: string
    let issueAId: string
    let planAId: string
    let planARevisionId: string
    let phase1Id: string
    let phase2Id: string

    let tenantBId: string
    let orgB: string
    let projectBId: string

    beforeEach(async () => {
      const suffix = randomUUID().slice(0, 8)
      tenantAId = generateId('tenant')
      orgA = `one-brief-org-a-${suffix}`
      projectAId = generateId('project')
      issueAId = generateId('issue')

      tenantBId = generateId('tenant')
      orgB = `one-brief-org-b-${suffix}`
      projectBId = generateId('project')

      await prisma.tenant.createMany({
        data: [
          { id: tenantAId, organizationId: orgA, createdAt: stamp, updatedAt: stamp },
          { id: tenantBId, organizationId: orgB, createdAt: stamp, updatedAt: stamp },
        ],
      })
      await prisma.project.createMany({
        data: [
          {
            id: projectAId,
            tenantId: tenantAId,
            key: `OBA${suffix.slice(0, 4).toUpperCase()}`,
            slug: `one-brief-a-${suffix}`,
            name: 'One Brief Org A',
            createdAt: stamp,
            updatedAt: stamp,
          },
          {
            id: projectBId,
            tenantId: tenantBId,
            key: `OBB${suffix.slice(0, 4).toUpperCase()}`,
            slug: `one-brief-b-${suffix}`,
            name: 'One Brief Org B',
            createdAt: stamp,
            updatedAt: stamp,
          },
        ],
      })
      await createIssueFixture({
        data: {
          id: issueAId,
          tenantId: tenantAId,
          projectId: projectAId,
          number: 1,
          identifier: `OBA${suffix.slice(0, 4).toUpperCase()}-1`,
          title: 'One Brief DB issue',
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
      const createdPlan = ok(
        await plansService.create(orgA, projectAId, {
          title: 'One Brief Plan',
          body: '# One Brief Plan',
        })
      )
      planAId = createdPlan.id
      const planRev = await prisma.planRevision.findFirstOrThrow({
        where: { planId: planAId },
      })
      planARevisionId = planRev.id
      phase1Id = ok(
        await planPhasesService.createPhase(orgA, projectAId, planAId, {
          number: 1,
          title: 'Phase One',
          issueIds: [issueAId],
        })
      ).id
      phase2Id = ok(
        await planPhasesService.createPhase(orgA, projectAId, planAId, {
          number: 2,
          title: 'Phase Two',
        })
      ).id
    })

    afterEach(async () => {
      await prisma.tenant.deleteMany({
        where: { id: { in: [tenantAId, tenantBId] } },
      })
    })

    afterAll(async () => {
      await disconnectDb()
    })

    it('supports phase-only Brief -> Run 1 attempt pinned to r1 -> edit creates r2 + brief.changed notice -> Run 2 retry attempt pinned to r2 + structural lock while live', async () => {
      // 1. Create a phase-only Brief (no Run yet) and read its context (Item 6).
      const phaseBrief = ok(
        await planService.createPhaseBrief(orgA, phase1Id, {
          key: '01-phase-one',
          title: 'Phase 1 (r1)',
          bodyMarkdown: 'Original r1 instructions.',
          objective: 'Deliver r1 cleanly.',
          dataLevel: 'restricted',
          size: 'large',
          status: 'ready',
        })
      )
      expect(phaseBrief.runId).toBeNull()
      expect(phaseBrief.currentRevision).toBe(1)

      const preRunCtx = ok(await getBriefContext(orgA, phaseBrief.id))
      expect(preRunCtx.run).toBeNull()
      expect(preRunCtx.resume?.links.run).toBeNull()
      expect(preRunCtx.markdown).toContain('Original r1 instructions.')

      // 2. Start Run 1 and join Attempt 1 -> places the Brief in Run 1, pinned to r1.
      const run1 = ok(
        await runs.createRun(orgA, issueAId, {
          title: 'Deliver phase 1 one-brief implementation',
          planId: planAId,
          planRevisionId: planARevisionId,
        })
      ).run
      const exec1Row = await prisma.execution.create({
        data: {
          id: generateId('execution'),
          tenantId: tenantAId,
          runId: run1.id,
          role: 'implementer',
          status: 'running',
          startedAt: stamp,
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
      const join1 = ok(
        await executionService.joinBriefAttempt(orgA, phaseBrief.id, {
          sessionId: exec1Row.id,
          requireBriefRun: true,
        })
      )
      expect(join1.brief.runId).toBe(run1.id)
      expect(join1.execution.briefRevisionId).toBeTruthy()
      const attempt1Id = join1.execution.id
      const rev1Id = join1.execution.briefRevisionId!

      // 3. While Attempt 1 is live, structural edits lock (Item 4) while text edits create r2 + notice.
      const locked = await planService.updateBrief(orgA, phaseBrief.id, {
        dataLevel: 'public',
      })
      expect(locked.error?.code).toBe('projects/brief-structure-locked')

      const longBodyR2 = `Updated r2 instructions. ${'Detail step for phase 1. '.repeat(120)} FINAL-R2-MARKER`
      const edited = ok(
        await planService.updateBrief(orgA, phaseBrief.id, {
          title: 'Phase 1 (r2)',
          bodyMarkdown: longBodyR2,
          revisionNote: 'Added missing acceptance detail after attempt 1 started',
        })
      )
      expect(edited.currentRevision).toBe(2)

      const notices = await prisma.executionNotice.findMany({
        where: { tenantId: tenantAId, recipientExecutionId: attempt1Id },
      })
      expect(notices.some((n) => n.kind === 'brief.changed')).toBe(true)

      // Attempt 1 stays pinned to r1 and is warned without replacing its text.
      const ctx1 = ok(
        await getBriefContext(orgA, phaseBrief.id, { executionId: attempt1Id })
      )
      expect(ctx1.resume?.revision).toBe(1)
      expect(ctx1.resume?.latestRevision).toBe(2)
      expect(ctx1.resume?.isStale).toBe(true)
      expect(ctx1.brief.bodyMarkdown).toBe('Original r1 instructions.')
      expect(ctx1.markdown).not.toContain('FINAL-R2-MARKER')

      // 4. End Attempt 1, start Run 2 (retry), and join Attempt 2 on the SAME Brief -> moves Brief to Run 2, pins r2.
      await prisma.execution.update({
        where: { id: attempt1Id },
        data: { status: 'failed', finishedAt: stamp + 100n, updatedAt: stamp + 100n },
      })
      // Once no worker is live, structural edits succeed.
      const unlocked = ok(
        await planService.updateBrief(orgA, phaseBrief.id, {
          size: 'medium',
        })
      )
      expect(unlocked.size).toBe('medium')

      const run2 = ok(
        await runs.createRun(orgA, issueAId, {
          title: 'Retry phase 1 one-brief implementation',
          planId: planAId,
          planRevisionId: planARevisionId,
        })
      ).run
      const exec2Row = await prisma.execution.create({
        data: {
          id: generateId('execution'),
          tenantId: tenantAId,
          runId: run2.id,
          role: 'implementer',
          status: 'running',
          startedAt: stamp + 200n,
          createdAt: stamp + 200n,
          updatedAt: stamp + 200n,
        },
      })
      const refused = await executionService.joinBriefAttempt(
        orgA,
        phaseBrief.id,
        { sessionId: exec2Row.id, requireBriefRun: true }
      )
      expect(refused.data).toBeNull()
      expect(refused.error?.code).toBe('projects/brief-attempt-run-conflict')
      expect((await prisma.brief.findUnique({ where: { id: phaseBrief.id } }))?.runId)
        .toBe(run1.id)

      const join2 = ok(
        await executionService.joinBriefAttempt(orgA, phaseBrief.id, {
          sessionId: exec2Row.id,
        })
      )
      const attempt2Id = join2.execution.id
      expect(join2.brief.runId).toBe(run2.id)
      expect(join2.execution.briefRevisionId).toBeTruthy()
      expect(join2.execution.briefRevisionId).not.toBe(rev1Id)

      const ctx2 = ok(
        await getBriefContext(orgA, phaseBrief.id, { executionId: attempt2Id })
      )
      expect(ctx2.resume?.revision).toBe(2)
      expect(ctx2.resume?.isStale).toBe(false)
      expect(ctx2.resume?.changedSinceLastAttempt?.fromRevision).toBe(1)
      expect(ctx2.resume?.changedSinceLastAttempt?.toRevision).toBe(2)
      // Resume section fits inside 2850 chars and names clipped characters explicitly (Item 1).
      const linksEnd = ctx2.markdown.indexOf('\n\n', ctx2.markdown.indexOf('## Links'))
      const resumeBlock = linksEnd === -1 ? ctx2.markdown : ctx2.markdown.slice(0, linksEnd)
      expect(resumeBlock.length).toBeLessThanOrEqual(2850)
      expect(resumeBlock).toContain('[Clipped:')
      expect(resumeBlock).toContain('## Links')
      expect(ctx2.markdown).toContain('FINAL-R2-MARKER')

      // 5. D06 unique index: a second parentless Brief on phase 1 fails at service AND Postgres levels (Item 5),
      // while a child Brief in Run 1 referencing the phase root now placed in Run 2 succeeds (same phase).
      const crossRunChild = ok(
        await planService.createBrief(orgA, run1.id, {
          key: '01a-cross-run-child',
          title: 'Child in Run 1 under phase root in Run 2',
          bodyMarkdown: 'Split task',
          phaseId: phase1Id,
          parentBriefId: phaseBrief.id,
        })
      )
      expect(crossRunChild.parentBriefId).toBe(phaseBrief.id)

      const dupService = await planService.createBrief(orgA, run1.id, {
        key: '01-second-root',
        title: 'Duplicate root',
        bodyMarkdown: 'Should fail',
        phaseId: phase1Id,
      })
      expect(dupService.error?.code).toBe('projects/brief-phase-has-brief')

      await expect(
        prisma.brief.create({
          data: {
            id: generateId('brief'),
            tenantId: tenantAId,
            runId: run1.id,
            phaseId: phase1Id,
            key: '01-raw-dup',
            title: 'Raw DB dup',
            bodyMarkdown: 'Must hit projects_briefs_phase_root_key',
            status: 'ready',
            position: 1,
            scopePaths: [],
            forbiddenPaths: [],
            createdAt: stamp + 300n,
            updatedAt: stamp + 300n,
          },
        })
      ).rejects.toMatchObject({ code: 'P2002' })
    })

    it('keeps old continuation and unresolved blockers behind >30 progress notes, supports blocker resolution, isolates child Brief notes, and enforces real DB tenant isolation', async () => {
      const run = ok(
        await runs.createRun(orgA, issueAId, {
          title: 'Verify phase 1 notes and tenant isolation',
          planId: planAId,
          planRevisionId: planARevisionId,
        })
      ).run
      const rootBrief = ok(
        await planService.createBrief(orgA, run.id, {
          key: '01-root',
          title: 'Root Brief',
          bodyMarkdown: 'Root instructions',
          phaseId: phase1Id,
          status: 'ready',
        })
      )
      const childA = ok(
        await planService.createBrief(orgA, run.id, {
          key: '01a-child-a',
          title: 'Child A',
          bodyMarkdown: 'Child A instructions',
          phaseId: phase1Id,
          parentBriefId: rootBrief.id,
          status: 'ready',
        })
      )
      const childB = ok(
        await planService.createBrief(orgA, run.id, {
          key: '01b-child-b',
          title: 'Child B',
          bodyMarkdown: 'Child B instructions',
          phaseId: phase1Id,
          parentBriefId: rootBrief.id,
          status: 'ready',
        })
      )

      // Insert old continuation + old blocker + 35 newer progress notes on rootBrief.
      const revs = ok(await planService.listBriefRevisions(orgA, rootBrief.id))
      const rev1Id = revs[0]!.id
      const oldContId = generateId('phaseNote')
      const oldBlockerId = generateId('phaseNote')
      await prisma.phaseNote.createMany({
        data: [
          {
            id: oldContId,
            tenantId: tenantAId,
            briefId: rootBrief.id,
            phaseId: phase1Id,
            briefRevisionId: rev1Id,
            briefRevision: 1,
            kind: 'continuation',
            bodyMarkdown: 'OLD-CONTINUATION-MUST-SURVIVE',
            createdAt: 1000n,
          },
          {
            id: oldBlockerId,
            tenantId: tenantAId,
            briefId: rootBrief.id,
            phaseId: phase1Id,
            briefRevisionId: rev1Id,
            briefRevision: 1,
            kind: 'blocker',
            bodyMarkdown: 'OLD-BLOCKER-MUST-SURVIVE',
            createdAt: 1001n,
          },
          ...Array.from({ length: 35 }, (_, idx) => ({
            id: generateId('phaseNote'),
            tenantId: tenantAId,
            briefId: rootBrief.id,
            phaseId: phase1Id,
            briefRevisionId: rev1Id,
            briefRevision: 1,
            kind: 'progress',
            bodyMarkdown: `Progress update #${idx + 1}`,
            createdAt: BigInt(2000 + idx),
          })),
        ],
      })

      // Item 10: continuation & open blocker still appear despite 35 newer progress notes.
      const beforeResolve = ok(await getBriefContext(orgA, rootBrief.id))
      expect(beforeResolve.resume?.notes.map((n) => n.id)).toEqual([
        oldContId,
        oldBlockerId,
      ])

      // Item 3: resolve blocker; second resolve preserves first timestamp; disappears from resume.
      ok(await planService.resolveBriefNote(orgA, rootBrief.id, oldBlockerId))
      const resolvedRow1 = await prisma.phaseNote.findUniqueOrThrow({
        where: { id: oldBlockerId },
      })
      expect(resolvedRow1.resolvedAt).not.toBeNull()
      ok(await planService.resolveBriefNote(orgA, rootBrief.id, oldBlockerId))
      const resolvedRow2 = await prisma.phaseNote.findUniqueOrThrow({
        where: { id: oldBlockerId },
      })
      expect(resolvedRow2.resolvedAt).toBe(resolvedRow1.resolvedAt)

      const afterResolve = ok(await getBriefContext(orgA, rootBrief.id))
      expect(afterResolve.resume?.notes.map((n) => n.id)).toEqual([oldContId])

      // Item 9: child Brief notes are isolated from sibling child Briefs.
      ok(
        await planService.addBriefNote(orgA, childA.id, {
          kind: 'progress',
          bodyMarkdown: 'CHILD-A-PRIVATE-NOTE',
        })
      )
      const childBNotes = ok(await planService.listBriefNotes(orgA, childB.id, 50))
      expect(
        childBNotes.some((n) => n.bodyMarkdown.includes('CHILD-A-PRIVATE-NOTE'))
      ).toBe(false)

      // Item 8: plan-phases addNote rejects Brief from another phase, cross-Brief briefRevisionId, and bogus briefRevision.
      const wrongPhaseNote = await planPhasesService.addNote(
        orgA,
        projectAId,
        planAId,
        phase2Id,
        {
          kind: 'progress',
          bodyMarkdown: 'Wrong phase brief',
          briefId: rootBrief.id,
        }
      )
      expect(wrongPhaseNote.error?.code).toBe('projects/invalid-request')

      const childARevs = ok(await planService.listBriefRevisions(orgA, childA.id))
      const crossBriefRevNote = await planPhasesService.addNote(
        orgA,
        projectAId,
        planAId,
        phase1Id,
        {
          kind: 'progress',
          bodyMarkdown: 'Cross-brief revision id',
          briefId: rootBrief.id,
          briefRevisionId: childARevs[0]!.id,
        }
      )
      expect(crossBriefRevNote.error?.code).toBe('projects/invalid-request')

      const bogusRevNote = await planPhasesService.addNote(
        orgA,
        projectAId,
        planAId,
        phase1Id,
        {
          kind: 'progress',
          bodyMarkdown: 'Bogus rev without briefId',
          briefRevision: 99,
        }
      )
      expect(bogusRevNote.error?.code).toBe('projects/invalid-request')

      // Real multi-tenant isolation in Postgres: Org B cannot read or mutate Org A's Brief.
      expect((await planService.retrieveBrief(orgB, rootBrief.id)).error?.code).toBe(
        'projects/brief-not-found'
      )
      expect((await planService.listBriefRevisions(orgB, rootBrief.id)).error?.code).toBe(
        'projects/brief-not-found'
      )
      expect((await planService.listBriefNotes(orgB, rootBrief.id)).error?.code).toBe(
        'projects/brief-not-found'
      )
      expect(
        (
          await planService.addBriefNote(orgB, rootBrief.id, {
            kind: 'progress',
            bodyMarkdown: 'Cross-tenant injection',
          })
        ).error?.code
      ).toBe('projects/brief-not-found')
      expect(
        (await planService.resolveBriefNote(orgB, rootBrief.id, oldBlockerId)).error
          ?.code
      ).toBe('projects/brief-not-found')
      expect(
        (await planService.updateBrief(orgB, rootBrief.id, { title: 'Tampered' }))
          .error?.code
      ).toBe('projects/brief-not-found')
      expect((await getBriefContext(orgB, rootBrief.id)).error?.code).toBe(
        'projects/brief-not-found'
      )
      const untouched = await prisma.brief.findUniqueOrThrow({
        where: { id: rootBrief.id },
      })
      expect(untouched.title).toBe('Root Brief')
    })

    it('Item 1: refuses moving a Brief while a live attempt exists in another Run, allows same-Run live attempt, and keeps attempt-based attribution after move (two orgs)', async () => {
      const brief = ok(
        await planService.createPhaseBrief(orgA, phase1Id, {
          key: '01-live-lock',
          title: 'Phase 1 live lock',
          bodyMarkdown: 'Initial text',
          status: 'ready',
        })
      )
      const run1 = ok(
        await runs.createRun(orgA, issueAId, {
          title: 'Run 1 for live attempt lock',
          planId: planAId,
          planRevisionId: planARevisionId,
        })
      ).run
      const run2 = ok(
        await runs.createRun(orgA, issueAId, {
          title: 'Run 2 competing for live brief',
          planId: planAId,
          planRevisionId: planARevisionId,
        })
      ).run

      const exec1 = await prisma.execution.create({
        data: {
          id: generateId('execution'),
          tenantId: tenantAId,
          runId: run1.id,
          role: 'implementer',
          status: 'running',
          startedAt: stamp,
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
      const join1 = ok(
        await executionService.joinBriefAttempt(orgA, brief.id, {
          sessionId: exec1.id,
        })
      )
      expect(join1.brief.runId).toBe(run1.id)

      // While Attempt 1 is live in Run 1, all three entry points into Run 2 must refuse with projects/brief-live-attempt.
      const exec2 = await prisma.execution.create({
        data: {
          id: generateId('execution'),
          tenantId: tenantAId,
          runId: run2.id,
          role: 'implementer',
          status: 'running',
          startedAt: stamp + 10n,
          createdAt: stamp + 10n,
          updatedAt: stamp + 10n,
        },
      })
      const orch2 = await prisma.execution.create({
        data: {
          id: generateId('execution'),
          tenantId: tenantAId,
          runId: run2.id,
          role: 'orchestrator',
          status: 'running',
          startedAt: stamp + 11n,
          createdAt: stamp + 11n,
          updatedAt: stamp + 11n,
        },
      })

      const joinCrossRun = await executionService.joinBriefAttempt(
        orgA,
        brief.id,
        { sessionId: exec2.id }
      )
      expect(joinCrossRun.error?.code).toBe('projects/brief-live-attempt')
      expect(joinCrossRun.error?.httpStatus).toBe(409)

      const createCrossRun = await executionService.createExecution(
        orgA,
        run2.id,
        { role: 'implementer', briefId: brief.id }
      )
      expect(createCrossRun.error?.code).toBe('projects/brief-live-attempt')

      const delegateCrossRun = await managedDelegationService.createDelegation(
        orgA,
        {
          parentExecutionId: orch2.id,
          runId: run2.id,
          briefId: brief.id,
          role: 'implementer',
        }
      )
      expect(delegateCrossRun.error?.code).toBe('projects/brief-live-attempt')

      // Brief stayed in Run 1 and exec2 remained unattached.
      const afterRefusals = await prisma.brief.findUniqueOrThrow({
        where: { id: brief.id },
      })
      expect(afterRefusals.runId).toBe(run1.id)
      const exec2After = await prisma.execution.findUniqueOrThrow({
        where: { id: exec2.id },
      })
      expect(exec2After.briefId).toBeNull()

      // A second live attempt in the SAME Run (run1) is still allowed.
      const exec1b = await prisma.execution.create({
        data: {
          id: generateId('execution'),
          tenantId: tenantAId,
          runId: run1.id,
          role: 'implementer',
          status: 'running',
          startedAt: stamp + 15n,
          createdAt: stamp + 15n,
          updatedAt: stamp + 15n,
        },
      })
      const joinSameRun = ok(
        await executionService.joinBriefAttempt(orgA, brief.id, {
          sessionId: exec1b.id,
        })
      )
      expect(joinSameRun.brief.runId).toBe(run1.id)

      // Finish both Run 1 attempts, then Run 2 takes the Brief.
      const attempt1Id = join1.execution.id
      const attempt1bId = joinSameRun.execution.id
      await prisma.execution.updateMany({
        where: { id: { in: [attempt1Id, attempt1bId] } },
        data: { status: 'failed', finishedAt: stamp + 50n, updatedAt: stamp + 50n },
      })
      const join2 = ok(
        await executionService.joinBriefAttempt(orgA, brief.id, {
          sessionId: exec2.id,
        })
      )
      expect(join2.brief.runId).toBe(run2.id)

      // Attempt 1 (from Run 1) keeps note, check, and context attribution even after Brief moved to Run 2,
      // and recording a check in Run 1 must NOT move the Brief back to Run 1.
      const lateNote = ok(
        await planService.addBriefNote(orgA, brief.id, {
          kind: 'progress',
          bodyMarkdown: 'Late note attributed to Run 1 attempt',
          authorExecutionId: attempt1Id,
        })
      )
      expect(lateNote.authorExecutionId).toBe(attempt1Id)

      const lateCheck = ok(
        await executionService.createCheck(orgA, run1.id, {
          name: 'late-run1-check',
          kind: 'unit-test',
          status: 'passed',
          briefId: brief.id,
          executionId: attempt1Id,
        })
      )
      expect(lateCheck.briefId).toBe(brief.id)
      expect(
        (await prisma.brief.findUniqueOrThrow({ where: { id: brief.id } })).runId
      ).toBe(run2.id)

      const ctx1 = ok(
        await getBriefContext(orgA, brief.id, { executionId: attempt1Id })
      )
      expect(ctx1.run?.id).toBe(run1.id)
      expect(ctx1.resume?.revision).toBe(1)

      // Org B cannot inspect, join, or annotate Org A's Brief.
      expect(
        (
          await executionService.joinBriefAttempt(orgB, brief.id, {
            sessionId: exec2.id,
          })
        ).error?.code
      ).toBe('projects/brief-not-found')
      expect(
        (
          await executionService.createCheck(orgB, run1.id, {
            name: 'cross-org-check',
            kind: 'unit-test',
            status: 'passed',
            briefId: brief.id,
          })
        ).error?.code
      ).toBe('projects/run-not-found')
    })

    it('Item 2: refused delegation, refused join, refused check, and P2002 key collision never move the Brief or leave partial writes (two orgs)', async () => {
      const run1 = ok(
        await runs.createRun(orgA, issueAId, {
          title: 'Run 1 atomic placement',
          planId: planAId,
          planRevisionId: planARevisionId,
        })
      ).run
      const run2 = ok(
        await runs.createRun(orgA, issueAId, {
          title: 'Run 2 atomic placement',
          planId: planAId,
          planRevisionId: planARevisionId,
        })
      ).run
      const brief = ok(
        await planService.createBrief(orgA, run1.id, {
          key: '01-atomic',
          title: 'Atomic phase brief',
          bodyMarkdown: 'Body',
          phaseId: phase1Id,
          status: 'ready',
        })
      )
      const child = ok(
        await planService.createBrief(orgA, run1.id, {
          key: '01a-atomic-child',
          title: 'Atomic child brief',
          bodyMarkdown: 'Child body',
          phaseId: phase1Id,
          parentBriefId: brief.id,
          status: 'ready',
        })
      )
      const orch2 = await prisma.execution.create({
        data: {
          id: generateId('execution'),
          tenantId: tenantAId,
          runId: run2.id,
          role: 'orchestrator',
          status: 'running',
          startedAt: stamp,
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
      const exec2 = await prisma.execution.create({
        data: {
          id: generateId('execution'),
          tenantId: tenantAId,
          runId: run2.id,
          role: 'implementer',
          status: 'running',
          startedAt: stamp + 1n,
          createdAt: stamp + 1n,
          updatedAt: stamp + 1n,
        },
      })

      // A. Open decision blocks createDelegation BEFORE moving the Brief to Run 2.
      const openDecision = ok(
        await phaseService.createScopedDecision(
          orgA,
          { phaseId: phase1Id },
          {
            title: 'OPEN: Blocking question before Run 2',
            kind: 'open-question',
            bodyMarkdown: 'Needs answer',
          }
        )
      )
      const blockedDelegation = await managedDelegationService.createDelegation(
        orgA,
        {
          parentExecutionId: orch2.id,
          runId: run2.id,
          briefId: brief.id,
          role: 'implementer',
        }
      )
      expect(blockedDelegation.error?.code).toBe(
        'projects/brief-blocked-by-decision'
      )
      expect(
        (await prisma.brief.findUniqueOrThrow({ where: { id: brief.id } })).runId
      ).toBe(run1.id)
      expect(
        await prisma.execution.count({
          where: { tenantId: tenantAId, parentExecutionId: orch2.id },
        })
      ).toBe(0)
      await prisma.decision.update({
        where: { id: openDecision.id },
        data: { status: 'accepted' },
      })

      // B. Closed Brief blocks joinBriefAttempt BEFORE moving the Brief to Run 2.
      ok(await planService.updateBrief(orgA, brief.id, { status: 'completed' }))
      const closedJoin = await executionService.joinBriefAttempt(
        orgA,
        brief.id,
        { sessionId: exec2.id }
      )
      expect(closedJoin.error?.code).toBe('projects/brief-closed')
      expect(
        (await prisma.brief.findUniqueOrThrow({ where: { id: brief.id } })).runId
      ).toBe(run1.id)
      ok(await planService.updateBrief(orgA, brief.id, { status: 'ready' }))

      // C. Rule 5 conflict (session already bound to another Brief) refuses WITHOUT moving brief.
      const otherBrief = ok(
        await planService.createBrief(orgA, run2.id, {
          key: '02-other',
          title: 'Other brief in Run 2',
          bodyMarkdown: 'Body',
          status: 'ready',
        })
      )
      const boundAttempt = ok(
        await executionService.joinBriefAttempt(orgA, otherBrief.id, {
          sessionId: exec2.id,
        })
      )
      const rule5Conflict = await executionService.joinBriefAttempt(
        orgA,
        brief.id,
        { sessionId: boundAttempt.execution.id }
      )
      expect(rule5Conflict.error?.code).toBe('projects/brief-attempt-conflict')
      expect(
        (await prisma.brief.findUniqueOrThrow({ where: { id: brief.id } })).runId
      ).toBe(run1.id)

      // D. createCheck in Run 2 referencing a phase Brief in Run 1 (no Run 2 attempt) fails and does NOT move it.
      const badCheck = await executionService.createCheck(orgA, run2.id, {
        name: 'unauthorized-move-check',
        kind: 'unit-test',
        status: 'passed',
        briefId: brief.id,
      })
      expect(badCheck.error?.code).toBe('projects/execution-brief-run-mismatch')
      expect(
        (await prisma.brief.findUniqueOrThrow({ where: { id: brief.id } })).runId
      ).toBe(run1.id)

      // E. getBriefContext never mutates brief.runId.
      ok(await getBriefContext(orgA, brief.id))
      expect(
        (await prisma.brief.findUniqueOrThrow({ where: { id: brief.id } })).runId
      ).toBe(run1.id)

      // F. P2002 key collision in Run 2 rolls back BOTH Brief move AND child move AND Execution attachment.
      ok(
        await planService.createBrief(orgA, run2.id, {
          key: '01-atomic',
          title: 'Colliding key in Run 2',
          bodyMarkdown: 'Collision',
          status: 'ready',
        })
      )
      const freshExec2 = await prisma.execution.create({
        data: {
          id: generateId('execution'),
          tenantId: tenantAId,
          runId: run2.id,
          role: 'implementer',
          status: 'running',
          startedAt: stamp + 5n,
          createdAt: stamp + 5n,
          updatedAt: stamp + 5n,
        },
      })
      const keyConflict = await executionService.joinBriefAttempt(
        orgA,
        brief.id,
        { sessionId: freshExec2.id }
      )
      expect(keyConflict.error?.code).toBe('projects/invalid-request')
      expect(
        (await prisma.brief.findUniqueOrThrow({ where: { id: brief.id } })).runId
      ).toBe(run1.id)
      expect(
        (await prisma.brief.findUniqueOrThrow({ where: { id: child.id } })).runId
      ).toBe(run1.id)
      expect(
        await prisma.execution.count({
          where: { tenantId: tenantAId, parentExecutionId: freshExec2.id },
        })
      ).toBe(0)

      // Org B cannot delegate against Org A's execution/Brief.
      expect(
        (
          await managedDelegationService.createDelegation(orgB, {
            parentExecutionId: orch2.id,
            runId: run2.id,
            briefId: brief.id,
          })
        ).error?.code
      ).toBe('projects/execution-parent-not-found')
    })

    it('Item 3: worker token in Run 2 (same project) is authorized to retry a phase Brief sitting in Run 1, while another project or org is denied', async () => {
      const brief = ok(
        await planService.createPhaseBrief(orgA, phase1Id, {
          key: '01-retry-auth',
          title: 'Retryable phase brief',
          bodyMarkdown: 'Retry me',
          status: 'ready',
        })
      )
      const run1 = ok(
        await runs.createRun(orgA, issueAId, {
          title: 'Run 1 initial attempt',
          planId: planAId,
          planRevisionId: planARevisionId,
        })
      ).run
      const run2 = ok(
        await runs.createRun(orgA, issueAId, {
          title: 'Run 2 retry attempt',
          planId: planAId,
          planRevisionId: planARevisionId,
        })
      ).run
      const exec1 = await prisma.execution.create({
        data: {
          id: generateId('execution'),
          tenantId: tenantAId,
          runId: run1.id,
          role: 'implementer',
          status: 'running',
          startedAt: stamp,
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
      const join1 = ok(
        await executionService.joinBriefAttempt(orgA, brief.id, {
          sessionId: exec1.id,
        })
      )
      await prisma.execution.update({
        where: { id: join1.execution.id },
        data: { status: 'failed', finishedAt: stamp + 50n, updatedAt: stamp + 50n },
      })

      // Same-project unattached worker in Run 2 with NO briefId/phaseId grant is DENIED (B1).
      const exec2 = await prisma.execution.create({
        data: {
          id: generateId('execution'),
          tenantId: tenantAId,
          runId: run2.id,
          role: 'implementer',
          status: 'running',
          startedAt: stamp + 60n,
          createdAt: stamp + 60n,
          updatedAt: stamp + 60n,
        },
      })
      const unscopedToken2 = ok(
        await delegationService.issueDelegationToken(orgA, exec2.id, {})
      )
      expect(
        await authorizeWorkerRequest({
          organizationId: orgA,
          token: unscopedToken2.token,
          method: 'GET',
          route: '/delivery/briefs/:briefId/context',
          params: { briefId: brief.id },
          body: {},
        })
      ).toBe(false)
      expect(
        await authorizeWorkerRequest({
          organizationId: orgA,
          token: unscopedToken2.token,
          method: 'POST',
          route: '/delivery/briefs/:briefId/attempts',
          params: { briefId: brief.id },
          body: {},
        })
      ).toBe(false)

      // Unattached worker with explicit briefId in grant can read context and retry (Item 3 + B1),
      // but CANNOT post notes onto Run 1's Brief before joining.
      const token2 = ok(
        await delegationService.issueDelegationToken(orgA, exec2.id, {
          briefId: brief.id,
        })
      )
      expect(
        await authorizeWorkerRequest({
          organizationId: orgA,
          token: token2.token,
          method: 'POST',
          route: '/delivery/briefs/:briefId/notes',
          params: { briefId: brief.id },
          body: { kind: 'progress', bodyMarkdown: 'Premature note' },
        })
      ).toBe(false)

      const canReadCtx = await authorizeWorkerRequest({
        organizationId: orgA,
        token: token2.token,
        method: 'GET',
        route: '/delivery/briefs/:briefId/context',
        params: { briefId: brief.id },
        body: {},
      })
      expect(canReadCtx).toBe(true)

      const retryBody: Record<string, unknown> = {}
      const canRetry = await authorizeWorkerRequest({
        organizationId: orgA,
        token: token2.token,
        method: 'POST',
        route: '/delivery/briefs/:briefId/attempts',
        params: { briefId: brief.id },
        body: retryBody,
      })
      expect(canRetry).toBe(true)
      expect(retryBody.sessionId).toBe(exec2.id)

      // Completing the join moves the Brief into Run 2.
      const joined = ok(
        await executionService.joinBriefAttempt(orgA, brief.id, {
          sessionId: exec2.id,
        })
      )
      expect(joined.brief.runId).toBe(run2.id)

      // Once bound to phase 1's Brief, that worker CANNOT read, note, or join a phase-2 Brief (B1).
      const phase2Brief = ok(
        await planService.createPhaseBrief(orgA, phase2Id, {
          key: '02-other-phase',
          title: 'Other phase brief',
          bodyMarkdown: 'Must stay isolated',
          status: 'ready',
        })
      )
      const boundToken = ok(
        await delegationService.issueDelegationToken(orgA, joined.execution.id, {})
      )
      for (const [method, route, body] of [
        ['GET', '/delivery/briefs/:briefId', {}],
        ['POST', '/delivery/briefs/:briefId/notes', { kind: 'progress', bodyMarkdown: 'Hijack' }],
        ['POST', '/delivery/briefs/:briefId/attempts', {}],
      ] as const) {
        expect(
          await authorizeWorkerRequest({
            organizationId: orgA,
            token: boundToken.token,
            method,
            route,
            params: { briefId: phase2Brief.id },
            body: { ...body },
          }),
          `bound worker ${method} ${route} on phase2Brief`
        ).toBe(false)
      }

      // Unattached worker with phaseId: phase2Id grant CAN join phase2Brief, while orchestrator keeps project-phase access.
      const exec3 = await prisma.execution.create({
        data: {
          id: generateId('execution'),
          tenantId: tenantAId,
          runId: run2.id,
          role: 'implementer',
          status: 'running',
          startedAt: stamp + 65n,
          createdAt: stamp + 65n,
          updatedAt: stamp + 65n,
        },
      })
      const phase2Token = ok(
        await delegationService.issueDelegationToken(orgA, exec3.id, {
          phaseId: phase2Id,
        })
      )
      expect(
        await authorizeWorkerRequest({
          organizationId: orgA,
          token: phase2Token.token,
          method: 'POST',
          route: '/delivery/briefs/:briefId/attempts',
          params: { briefId: phase2Brief.id },
          body: {},
        })
      ).toBe(true)
      expect(
        await authorizeWorkerRequest({
          organizationId: orgA,
          token: phase2Token.token,
          method: 'POST',
          route: '/delivery/briefs/:briefId/attempts',
          params: { briefId: brief.id },
          body: {},
        })
      ).toBe(false)

      // Worker in a different project within orgA is denied.
      const suffix = randomUUID().slice(0, 6)
      const projectA2Id = generateId('project')
      const issueA2Id = generateId('issue')
      await prisma.project.create({
        data: {
          id: projectA2Id,
          tenantId: tenantAId,
          key: `OA2${suffix.slice(0, 3).toUpperCase()}`,
          slug: `other-proj-${suffix}`,
          name: 'Other Project Org A',
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
      await createIssueFixture({
        data: {
          id: issueA2Id,
          tenantId: tenantAId,
          projectId: projectA2Id,
          number: 1,
          identifier: `OA2${suffix.slice(0, 3).toUpperCase()}-1`,
          title: 'Other project issue',
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
      const otherProjRun = ok(
        await runs.createRun(orgA, issueA2Id, { title: 'Other project run' })
      ).run
      const otherProjExec = await prisma.execution.create({
        data: {
          id: generateId('execution'),
          tenantId: tenantAId,
          runId: otherProjRun.id,
          role: 'implementer',
          status: 'running',
          startedAt: stamp + 70n,
          createdAt: stamp + 70n,
          updatedAt: stamp + 70n,
        },
      })
      const otherProjToken = ok(
        await delegationService.issueDelegationToken(orgA, otherProjExec.id, {})
      )
      expect(
        await authorizeWorkerRequest({
          organizationId: orgA,
          token: otherProjToken.token,
          method: 'POST',
          route: '/delivery/briefs/:briefId/attempts',
          params: { briefId: brief.id },
          body: {},
        })
      ).toBe(false)

      // Org B cannot verify org A's token or access org A's Brief.
      expect(
        await authorizeWorkerRequest({
          organizationId: orgB,
          token: token2.token,
          method: 'POST',
          route: '/delivery/briefs/:briefId/attempts',
          params: { briefId: brief.id },
          body: {},
        })
      ).toBe(false)
    })

    it('Item 4: refuses deleting any Brief that has attempts, including a phase Brief after its Run finished, while still allowing deletion of an unrun Brief (two orgs)', async () => {
      const run1 = ok(
        await runs.createRun(orgA, issueAId, {
          title: 'Run 1 to finish before delete check',
          planId: planAId,
          planRevisionId: planARevisionId,
        })
      ).run
      const phaseBrief = ok(
        await planService.createBrief(orgA, run1.id, {
          key: '01-history',
          title: 'Brief with history',
          bodyMarkdown: 'Must not be deleted',
          phaseId: phase1Id,
          status: 'ready',
        })
      )
      const exec1 = await prisma.execution.create({
        data: {
          id: generateId('execution'),
          tenantId: tenantAId,
          runId: run1.id,
          role: 'implementer',
          status: 'running',
          startedAt: stamp,
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
      const join1 = ok(
        await executionService.joinBriefAttempt(orgA, phaseBrief.id, {
          sessionId: exec1.id,
        })
      )
      ok(
        await planService.addBriefNote(orgA, phaseBrief.id, {
          kind: 'continuation',
          bodyMarkdown: 'Important handoff note',
          authorExecutionId: join1.execution.id,
        })
      )

      // Cannot delete while attempt exists in open Run.
      const deleteWhileOpen = await planService.deleteBrief(orgA, phaseBrief.id)
      expect(deleteWhileOpen.error?.code).toBe('projects/brief-has-attempts')
      expect(deleteWhileOpen.error?.httpStatus).toBe(409)

      // Finish Attempt 1 and finish Run 1 -> STILL must refuse deletion and preserve all history!
      await prisma.execution.update({
        where: { id: join1.execution.id },
        data: { status: 'failed', finishedAt: stamp + 50n, updatedAt: stamp + 50n },
      })
      await prisma.run.update({
        where: { id: run1.id },
        data: { status: 'failed', completedAt: stamp + 60n, updatedAt: stamp + 60n },
      })

      const deleteAfterFinishedRun = await planService.deleteBrief(
        orgA,
        phaseBrief.id
      )
      expect(deleteAfterFinishedRun.error?.code).toBe(
        'projects/brief-has-attempts'
      )

      // Brief, revision, note, and attempt all survived in Postgres.
      expect(
        await prisma.brief.findUnique({ where: { id: phaseBrief.id } })
      ).not.toBeNull()
      expect(
        await prisma.briefRevision.count({ where: { briefId: phaseBrief.id } })
      ).toBe(1)
      expect(
        await prisma.phaseNote.count({ where: { briefId: phaseBrief.id } })
      ).toBe(1)
      expect(
        await prisma.execution.count({ where: { briefId: phaseBrief.id } })
      ).toBe(1)

      // Org B cannot delete Org A's Brief.
      expect(
        (await planService.deleteBrief(orgB, phaseBrief.id)).error?.code
      ).toBe('projects/brief-not-found')

      // An unrun phase-only Brief (0 attempts) in an open Plan CAN still be deleted.
      const unrunBrief = ok(
        await planService.createPhaseBrief(orgA, phase2Id, {
          key: '02-unrun',
          title: 'Unrun brief',
          bodyMarkdown: 'Safe to delete',
          status: 'draft',
        })
      )
      const deleted = ok(await planService.deleteBrief(orgA, unrunBrief.id))
      expect(deleted).toEqual({
        object: 'projects.brief',
        id: unrunBrief.id,
        deleted: true,
      })
      expect(
        await prisma.brief.findUnique({ where: { id: unrunBrief.id } })
      ).toBeNull()
    })

    it('Item 5: setting Brief status to failed leaves closedAt null so retries succeed, while completed sets closedAt and blocks retries (two orgs)', async () => {
      const run1 = ok(
        await runs.createRun(orgA, issueAId, {
          title: 'Run 1 failed brief status test',
          planId: planAId,
          planRevisionId: planARevisionId,
        })
      ).run
      const run2 = ok(
        await runs.createRun(orgA, issueAId, {
          title: 'Run 2 retry after failed status',
          planId: planAId,
          planRevisionId: planARevisionId,
        })
      ).run
      const brief = ok(
        await planService.createBrief(orgA, run1.id, {
          key: '01-fail-retry',
          title: 'Retryable after manual failed status',
          bodyMarkdown: 'Body',
          phaseId: phase1Id,
          status: 'ready',
        })
      )

      const markedFailed = ok(
        await planService.updateBrief(orgA, brief.id, { status: 'failed' })
      )
      expect(markedFailed.status).toBe('failed')
      expect(markedFailed.closedAt).toBeNull()
      const failedRow = await prisma.brief.findUniqueOrThrow({
        where: { id: brief.id },
      })
      expect(failedRow.closedAt).toBeNull()

      // Retrying a failed Brief succeeds!
      const exec2 = await prisma.execution.create({
        data: {
          id: generateId('execution'),
          tenantId: tenantAId,
          runId: run2.id,
          role: 'implementer',
          status: 'running',
          startedAt: stamp + 10n,
          createdAt: stamp + 10n,
          updatedAt: stamp + 10n,
        },
      })
      const retryJoin = ok(
        await executionService.joinBriefAttempt(orgA, brief.id, {
          sessionId: exec2.id,
        })
      )
      expect(retryJoin.brief.runId).toBe(run2.id)

      // Marking completed sets closedAt and blocks further attempts.
      await prisma.execution.update({
        where: { id: retryJoin.execution.id },
        data: { status: 'completed', finishedAt: stamp + 20n, updatedAt: stamp + 20n },
      })
      const markedCompleted = ok(
        await planService.updateBrief(orgA, brief.id, { status: 'completed' })
      )
      expect(markedCompleted.closedAt).not.toBeNull()
      const exec3 = await prisma.execution.create({
        data: {
          id: generateId('execution'),
          tenantId: tenantAId,
          runId: run2.id,
          role: 'implementer',
          status: 'running',
          startedAt: stamp + 30n,
          createdAt: stamp + 30n,
          updatedAt: stamp + 30n,
        },
      })
      expect(
        (
          await executionService.joinBriefAttempt(orgA, brief.id, {
            sessionId: exec3.id,
          })
        ).error?.code
      ).toBe('projects/brief-closed')

      // Reopening from completed -> failed clears closedAt and lets retry succeed again.
      const reopenedFailed = ok(
        await planService.updateBrief(orgA, brief.id, { status: 'failed' })
      )
      expect(reopenedFailed.closedAt).toBeNull()
      const reopenJoin = ok(
        await executionService.joinBriefAttempt(orgA, brief.id, {
          sessionId: exec3.id,
        })
      )
      expect(reopenJoin.execution.briefId).toBe(brief.id)

      // Org B cannot change Org A's Brief status.
      expect(
        (await planService.updateBrief(orgB, brief.id, { status: 'completed' }))
          .error?.code
      ).toBe('projects/brief-not-found')
    })

    it('Item 6: moving a parent Brief to Run 2 moves child and grandchild Briefs atomically, and refuses if a child has a live attempt in Run 1 (two orgs)', async () => {
      const run1 = ok(
        await runs.createRun(orgA, issueAId, {
          title: 'Run 1 brief family',
          planId: planAId,
          planRevisionId: planARevisionId,
        })
      ).run
      const run2 = ok(
        await runs.createRun(orgA, issueAId, {
          title: 'Run 2 brief family move',
          planId: planAId,
          planRevisionId: planARevisionId,
        })
      ).run
      const step1 = ok(
        await planService.createStep(orgA, run1.id, {
          key: 'step-1',
          title: 'Run 1 step',
        })
      )
      const parent = ok(
        await planService.createBrief(orgA, run1.id, {
          key: '01-parent',
          title: 'Parent brief',
          bodyMarkdown: 'Parent',
          phaseId: phase1Id,
          stepId: step1.id,
          status: 'ready',
        })
      )
      const child = ok(
        await planService.createBrief(orgA, run1.id, {
          key: '01a-child',
          title: 'Child brief',
          bodyMarkdown: 'Child',
          phaseId: phase1Id,
          parentBriefId: parent.id,
          stepId: step1.id,
          status: 'ready',
        })
      )
      const grandchild = ok(
        await planService.createBrief(orgA, run1.id, {
          key: '01a1-grandchild',
          title: 'Grandchild brief',
          bodyMarkdown: 'Grandchild',
          phaseId: phase1Id,
          parentBriefId: child.id,
          status: 'ready',
        })
      )

      // Live attempt on child in Run 1 blocks moving parent to Run 2.
      const childExec = await prisma.execution.create({
        data: {
          id: generateId('execution'),
          tenantId: tenantAId,
          runId: run1.id,
          role: 'implementer',
          status: 'running',
          startedAt: stamp,
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
      const childJoin = ok(
        await executionService.joinBriefAttempt(orgA, child.id, {
          sessionId: childExec.id,
        })
      )
      const run2Exec = await prisma.execution.create({
        data: {
          id: generateId('execution'),
          tenantId: tenantAId,
          runId: run2.id,
          role: 'implementer',
          status: 'running',
          startedAt: stamp + 10n,
          createdAt: stamp + 10n,
          updatedAt: stamp + 10n,
        },
      })
      const blockedByChild = await executionService.joinBriefAttempt(
        orgA,
        parent.id,
        { sessionId: run2Exec.id }
      )
      expect(blockedByChild.error?.code).toBe('projects/brief-live-attempt')
      expect(
        (await prisma.brief.findUniqueOrThrow({ where: { id: parent.id } }))
          .runId
      ).toBe(run1.id)
      expect(
        (await prisma.brief.findUniqueOrThrow({ where: { id: child.id } }))
          .runId
      ).toBe(run1.id)
      expect(
        (await prisma.brief.findUniqueOrThrow({ where: { id: grandchild.id } }))
          .runId
      ).toBe(run1.id)

      // Finish child's attempt -> joining parent in Run 2 moves all three atomically and clears old stepId.
      await prisma.execution.update({
        where: { id: childJoin.execution.id },
        data: { status: 'failed', finishedAt: stamp + 20n, updatedAt: stamp + 20n },
      })
      const moved = ok(
        await executionService.joinBriefAttempt(orgA, parent.id, {
          sessionId: run2Exec.id,
        })
      )
      expect(moved.brief.runId).toBe(run2.id)
      expect(moved.brief.stepId).toBeNull()

      const run2Briefs = ok(await planService.listBriefs(orgA, run2.id))
      expect(run2Briefs.map((b) => b.id).sort()).toEqual(
        [parent.id, child.id, grandchild.id].sort()
      )
      expect(run2Briefs.every((b) => b.runId === run2.id && b.stepId === null)).toBe(
        true
      )
      // S2: Run 1 still lists Briefs that had attempts in Run 1 (child), without leaking parent/grandchild that never ran in Run 1.
      const run1Briefs = ok(await planService.listBriefs(orgA, run1.id))
      expect(run1Briefs.map((b) => b.id)).toEqual([child.id])
      expect(run1Briefs[0]!.runId).toBe(run2.id)
      expect((await planService.listBriefs(orgB, run2.id)).error?.code).toBe(
        'projects/run-not-found'
      )
    })

    it('Item 9: completed Plan refuses phase-only Brief creation, edits, notes, blocker resolution, and deletion in Postgres', async () => {
      const phaseBrief = ok(
        await planService.createPhaseBrief(orgA, phase1Id, {
          key: '01-plan-lock',
          title: 'Phase brief before plan completion',
          bodyMarkdown: 'Body',
          status: 'ready',
        })
      )
      const blocker = ok(
        await planService.addBriefNote(orgA, phaseBrief.id, {
          kind: 'blocker',
          bodyMarkdown: 'Open blocker before completion',
        })
      )

      await prisma.plan.update({
        where: { id: planAId },
        data: { status: 'completed', updatedAt: stamp + 100n },
      })

      expect(
        (
          await planService.createPhaseBrief(orgA, phase2Id, {
            key: '02-after-complete',
            title: 'Too late',
            bodyMarkdown: 'Nope',
          })
        ).error?.code
      ).toBe('plan/completed')
      expect(
        (await planService.updateBrief(orgA, phaseBrief.id, { title: 'Edit' }))
          .error?.code
      ).toBe('plan/completed')
      expect(
        (
          await planService.addBriefNote(orgA, phaseBrief.id, {
            kind: 'progress',
            bodyMarkdown: 'Late note',
          })
        ).error?.code
      ).toBe('plan/completed')
      expect(
        (
          await planService.resolveBriefNote(orgA, phaseBrief.id, blocker.id)
        ).error?.code
      ).toBe('plan/completed')
      expect((await planService.deleteBrief(orgA, phaseBrief.id)).error?.code).toBe(
        'plan/completed'
      )
    })

    it('S2: Run 1 listBriefs, getRunContext, and getRunHandoff retain moved attempt Briefs and allow cross-Run same-Plan dependencies (two orgs)', async () => {
      const run1 = ok(
        await runs.createRun(orgA, issueAId, {
          title: 'S2 Run 1',
          planId: planAId,
          planRevisionId: planARevisionId,
        })
      ).run
      const run2 = ok(
        await runs.createRun(orgA, issueAId, {
          title: 'S2 Run 2',
          planId: planAId,
          planRevisionId: planARevisionId,
        })
      ).run
      const briefA = ok(
        await planService.createBrief(orgA, run1.id, {
          key: '01-s2-a',
          title: 'Phase 1 brief',
          bodyMarkdown: 'Body A',
          phaseId: phase1Id,
          status: 'ready',
        })
      )
      const briefB = ok(
        await planService.createPhaseBrief(orgA, phase2Id, {
          key: '02-s2-b',
          title: 'Phase 2 phase-only brief',
          bodyMarkdown: 'Body B',
          status: 'ready',
        })
      )
      const exec1 = await prisma.execution.create({
        data: {
          id: generateId('execution'),
          tenantId: tenantAId,
          runId: run1.id,
          role: 'implementer',
          status: 'running',
          startedAt: stamp,
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
      const join1 = ok(
        await executionService.joinBriefAttempt(orgA, briefA.id, {
          sessionId: exec1.id,
        })
      )
      await prisma.execution.update({
        where: { id: join1.execution.id },
        data: { status: 'failed', finishedAt: stamp + 10n, updatedAt: stamp + 10n },
      })

      // Move briefA to Run 2.
      const exec2 = await prisma.execution.create({
        data: {
          id: generateId('execution'),
          tenantId: tenantAId,
          runId: run2.id,
          role: 'implementer',
          status: 'running',
          startedAt: stamp + 20n,
          createdAt: stamp + 20n,
          updatedAt: stamp + 20n,
        },
      })
      ok(
        await executionService.joinBriefAttempt(orgA, briefA.id, {
          sessionId: exec2.id,
        })
      )

      // Run 1 reads still show briefA because attempt 1 ran in Run 1.
      const run1Briefs = ok(await planService.listBriefs(orgA, run1.id))
      expect(run1Briefs.map((b) => b.id)).toContain(briefA.id)

      const run1Ctx = ok(await getRunContext(orgA, run1.id))
      expect(run1Ctx.briefs.map((b) => b.id)).toContain(briefA.id)

      const run1Handoff = ok(await getRunHandoff(orgA, run1.id))
      expect(run1Handoff.briefs.map((b) => b.id)).toContain(briefA.id)

      // Cross-Run / phase-only dependency within the same Plan succeeds in Run 1.
      const dep = ok(
        await planService.createDependency(orgA, run1.id, {
          fromType: 'brief',
          fromId: briefB.id,
          toType: 'brief',
          toId: briefA.id,
        })
      )
      expect(dep.fromId).toBe(briefB.id)
      expect(dep.toId).toBe(briefA.id)

      // Org B cannot read Run 1 context or handoff.
      expect((await getRunContext(orgB, run1.id)).error?.code).toBe(
        'projects/run-not-found'
      )
      expect((await getRunHandoff(orgB, run1.id)).error?.code).toBe(
        'projects/run-not-found'
      )
    })

    it('S3: moving a child Brief checks live parent attempts, moves the entire family together, rejects finished child Executions, and serializes concurrent attach races', async () => {
      const run1 = ok(
        await runs.createRun(orgA, issueAId, {
          title: 'S3 Run 1',
          planId: planAId,
          planRevisionId: planARevisionId,
        })
      ).run
      const run2 = ok(
        await runs.createRun(orgA, issueAId, {
          title: 'S3 Run 2',
          planId: planAId,
          planRevisionId: planARevisionId,
        })
      ).run
      const parent = ok(
        await planService.createBrief(orgA, run1.id, {
          key: '01-s3-parent',
          title: 'Parent',
          bodyMarkdown: 'Parent body',
          phaseId: phase1Id,
          status: 'ready',
        })
      )
      const child = ok(
        await planService.createBrief(orgA, run1.id, {
          key: '01a-s3-child',
          title: 'Child',
          bodyMarkdown: 'Child body',
          phaseId: phase1Id,
          parentBriefId: parent.id,
          status: 'ready',
        })
      )
      const grandchild = ok(
        await planService.createBrief(orgA, run1.id, {
          key: '01a1-s3-grandchild',
          title: 'Grandchild',
          bodyMarkdown: 'Grandchild body',
          phaseId: phase1Id,
          parentBriefId: child.id,
          status: 'ready',
        })
      )

      // 1. Live attempt on parent in Run 1 blocks moving child to Run 2.
      const parentExec = await prisma.execution.create({
        data: {
          id: generateId('execution'),
          tenantId: tenantAId,
          runId: run1.id,
          role: 'implementer',
          status: 'running',
          startedAt: stamp,
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
      const parentJoin = ok(
        await executionService.joinBriefAttempt(orgA, parent.id, {
          sessionId: parentExec.id,
        })
      )
      const childRun2Exec = await prisma.execution.create({
        data: {
          id: generateId('execution'),
          tenantId: tenantAId,
          runId: run2.id,
          role: 'implementer',
          status: 'running',
          startedAt: stamp + 10n,
          createdAt: stamp + 10n,
          updatedAt: stamp + 10n,
        },
      })
      const blockedChildMove = await executionService.joinBriefAttempt(
        orgA,
        child.id,
        { sessionId: childRun2Exec.id }
      )
      expect(blockedChildMove.error?.code).toBe('projects/brief-live-attempt')
      expect(
        (await prisma.brief.findUniqueOrThrow({ where: { id: child.id } })).runId
      ).toBe(run1.id)

      // 2. Finish parent attempt -> joining child in Run 2 moves ENTIRE family (parent + child + grandchild) atomically!
      await prisma.execution.update({
        where: { id: parentJoin.execution.id },
        data: { status: 'failed', finishedAt: stamp + 20n, updatedAt: stamp + 20n },
      })
      const movedFamily = ok(
        await executionService.joinBriefAttempt(orgA, child.id, {
          sessionId: childRun2Exec.id,
        })
      )
      expect(movedFamily.brief.runId).toBe(run2.id)
      const familyRows = await prisma.brief.findMany({
        where: { id: { in: [parent.id, child.id, grandchild.id] } },
      })
      expect(familyRows.every((r) => r.runId === run2.id)).toBe(true)
      // The Run 2 attempt finishes, which releases its claim on the Issue.
      await prisma.execution.update({
        where: { id: movedFamily.execution.id },
        data: {
          status: 'completed',
          finishedAt: stamp + 25n,
          updatedAt: stamp + 25n,
        },
      })

      // 3. Finished unattached child Execution cannot join a Brief (no side-effecting move).
      const orch = await prisma.execution.create({
        data: {
          id: generateId('execution'),
          tenantId: tenantAId,
          runId: run1.id,
          role: 'orchestrator',
          status: 'running',
          startedAt: stamp + 30n,
          createdAt: stamp + 30n,
          updatedAt: stamp + 30n,
        },
      })
      const finishedChild = await prisma.execution.create({
        data: {
          id: generateId('execution'),
          tenantId: tenantAId,
          runId: run1.id,
          parentExecutionId: orch.id,
          role: 'implementer',
          status: 'failed',
          startedAt: stamp + 31n,
          finishedAt: stamp + 32n,
          createdAt: stamp + 31n,
          updatedAt: stamp + 32n,
        },
      })
      const brief2 = ok(
        await planService.createPhaseBrief(orgA, phase2Id, {
          key: '02-s3-term',
          title: 'Phase 2 brief',
          bodyMarkdown: 'Body',
          status: 'ready',
        })
      )
      const termJoin = await executionService.joinBriefAttempt(orgA, brief2.id, {
        sessionId: finishedChild.id,
      })
      expect(termJoin.error).not.toBeNull()
      expect(
        (await prisma.brief.findUniqueOrThrow({ where: { id: brief2.id } })).runId
      ).toBeNull()

      // 4. Concurrent double attach on the same unattached child Execution onto two different Briefs:
      //    one succeeds, the other gets projects/brief-attempt-conflict (serialized by FOR UPDATE).
      const brief3 = ok(
        await planService.createBrief(orgA, run1.id, {
          key: '03-s3-race',
          title: 'Race brief',
          bodyMarkdown: 'Body',
          status: 'ready',
        })
      )
      const liveChild = await prisma.execution.create({
        data: {
          id: generateId('execution'),
          tenantId: tenantAId,
          runId: run1.id,
          parentExecutionId: orch.id,
          role: 'implementer',
          status: 'running',
          startedAt: stamp + 40n,
          createdAt: stamp + 40n,
          updatedAt: stamp + 40n,
        },
      })
      const [r1, r2] = await Promise.all([
        executionService.joinBriefAttempt(orgA, brief2.id, {
          sessionId: liveChild.id,
        }),
        executionService.joinBriefAttempt(orgA, brief3.id, {
          sessionId: liveChild.id,
        }),
      ])
      const successes = [r1, r2].filter((r) => r.error === null)
      const conflicts = [r1, r2].filter(
        (r) => r.error?.code === 'projects/brief-attempt-conflict'
      )
      expect(successes).toHaveLength(1)
      expect(conflicts).toHaveLength(1)
    })

    it('S4: serializes concurrent parentBriefId-clearing P2002 to 409, deduplicates concurrent identical text revisions, and guards live structural edits inside transaction', async () => {
      const run1 = ok(
        await runs.createRun(orgA, issueAId, {
          title: 'S4 Run 1',
          planId: planAId,
          planRevisionId: planARevisionId,
        })
      ).run
      const root = ok(
        await planService.createBrief(orgA, run1.id, {
          key: '01-s4-root',
          title: 'Root',
          bodyMarkdown: 'Root body',
          phaseId: phase1Id,
          status: 'ready',
        })
      )
      const child1 = ok(
        await planService.createBrief(orgA, run1.id, {
          key: '01a-s4-c1',
          title: 'Child 1',
          bodyMarkdown: 'Child 1 body',
          phaseId: phase1Id,
          parentBriefId: root.id,
          status: 'ready',
        })
      )
      const child2 = ok(
        await planService.createBrief(orgA, run1.id, {
          key: '01b-s4-c2',
          title: 'Child 2',
          bodyMarkdown: 'Child 2 body',
          phaseId: phase1Id,
          parentBriefId: root.id,
          status: 'ready',
        })
      )

      // 1. Concurrent identical text edits on root create only ONE new revision (r2, never r3).
      const [e1, e2] = await Promise.all([
        planService.updateBrief(orgA, root.id, {
          bodyMarkdown: 'Identical concurrent edit',
        }),
        planService.updateBrief(orgA, root.id, {
          bodyMarkdown: 'Identical concurrent edit',
        }),
      ])
      expect(e1.error).toBeNull()
      expect(e2.error).toBeNull()
      const rootAfter = await prisma.brief.findUniqueOrThrow({
        where: { id: root.id },
      })
      expect(rootAfter.currentRevision).toBe(2)
      expect(
        await prisma.briefRevision.count({ where: { briefId: root.id } })
      ).toBe(2)

      // 2. Clearing parentBriefId: null when phase already has a root returns 409 projects/brief-phase-has-brief.
      const dupRoot = await planService.updateBrief(orgA, child2.id, {
        parentBriefId: null,
      })
      expect(dupRoot.error?.code).toBe('projects/brief-phase-has-brief')
      expect(dupRoot.error?.httpStatus).toBe(409)

      // Race two children clearing parentBriefId: null concurrently in phase 2 (after detaching p2Root's phaseId) ->
      // one succeeds and the other gets 409 projects/brief-phase-has-brief (never HTTP 500 P2002).
      const p2Root = ok(
        await planService.createPhaseBrief(orgA, phase2Id, {
          key: '02-s4-root',
          title: 'Second phase root',
          bodyMarkdown: 'Body',
          status: 'ready',
        })
      )
      const p2C1 = ok(
        await planService.createPhaseBrief(orgA, phase2Id, {
          key: '02a-s4-c1',
          title: 'Second phase child one',
          bodyMarkdown: 'Body',
          parentBriefId: p2Root.id,
          status: 'ready',
        })
      )
      const p2C2 = ok(
        await planService.createPhaseBrief(orgA, phase2Id, {
          key: '02b-s4-c2',
          title: 'Second phase child two',
          bodyMarkdown: 'Body',
          parentBriefId: p2Root.id,
          status: 'ready',
        })
      )
      await prisma.brief.update({
        where: { id: p2Root.id },
        data: { runId: run1.id, phaseId: null },
      })
      const [clear1, clear2] = await Promise.all([
        planService.updateBrief(orgA, p2C1.id, { parentBriefId: null }),
        planService.updateBrief(orgA, p2C2.id, { parentBriefId: null }),
      ])
      const clearWins = [clear1, clear2].filter((r) => r.error === null)
      const clearConflicts = [clear1, clear2].filter(
        (r) => r.error?.code === 'projects/brief-phase-has-brief'
      )
      expect(clearWins).toHaveLength(1)
      expect(clearConflicts).toHaveLength(1)
      expect(clearConflicts[0]!.error?.httpStatus).toBe(409)

      // 3. Concurrent structural edit (size) vs joinBriefAttempt on child1 in Postgres:
      const execRace = await prisma.execution.create({
        data: {
          id: generateId('execution'),
          tenantId: tenantAId,
          runId: run1.id,
          role: 'implementer',
          status: 'running',
          startedAt: stamp + 50n,
          createdAt: stamp + 50n,
          updatedAt: stamp + 50n,
        },
      })
      const [structEdit, joinAttempt] = await Promise.all([
        planService.updateBrief(orgA, child1.id, { size: 'small' }),
        executionService.joinBriefAttempt(orgA, child1.id, {
          sessionId: execRace.id,
        }),
      ])
      expect(joinAttempt.error).toBeNull()
      if (structEdit.error !== null) {
        expect(structEdit.error.code).toBe('projects/brief-structure-locked')
        expect(structEdit.error.httpStatus).toBe(409)
      }
      // Once live, a subsequent structural edit MUST fail with 409 projects/brief-structure-locked.
      const lockedAfter = await planService.updateBrief(orgA, child1.id, {
        size: 'large',
      })
      expect(lockedAfter.error?.code).toBe('projects/brief-structure-locked')
      expect(lockedAfter.error?.httpStatus).toBe(409)
    })

    it('S5: importing an exported note with ref:<id> into a second Plan and child Brief succeeds without P2002 and stays idempotent', async () => {
      const firstImport = ok(
        await importPlanningFolder(orgA, projectAId, {
          folder: 's5-plan-one',
          issue: issueAId,
          files: [
            { path: 'plan.md', content: '# Plan One\n\n## Phases\n\n### Phase 1: First\n' },
            { path: 'briefs/01-first.md', content: '# First Brief\n\nDo first.\n' },
            {
              path: 'briefs/01-first.notes.md',
              content:
                '# Notes\n\n## 2026-11-25 [progress] (r1)\n\nInitial note body.\n',
            },
          ],
        })
      )
      const firstBriefItem = firstImport.items.find((i) => i.kind === 'brief')!
      const firstNotes = ok(
        await planService.listBriefNotes(orgA, firstBriefItem.id!)
      )
      expect(firstNotes).toHaveLength(1)
      const exportedNoteId = firstNotes[0]!.id

      // Import the exported ref:<exportedNoteId> into a SECOND Plan and also into a child Brief in the same org!
      const secondFiles = [
        { path: 'plan.md', content: '# Plan Two\n\n## Phases\n\n### Phase 1: Second\n' },
        { path: 'briefs/01-second.md', content: '# Second Brief\n\nDo second.\n' },
        {
          path: 'briefs/01a-child.md',
          content:
            '---\nparent: 01-second\n---\n# Child Brief\n\nDo child.\n',
        },
        {
          path: 'briefs/01-second.notes.md',
          content: `# Notes\n\n## 2026-11-25 [progress] (r1) ref:${exportedNoteId}\n\nCopied to Plan Two.\n`,
        },
        {
          path: 'briefs/01a-child.notes.md',
          content: `# Notes\n\n## 2026-11-25 [progress] (r1) ref:${exportedNoteId}\n\nCopied to Child Brief.\n`,
        },
      ]
      const secondImport = ok(
        await importPlanningFolder(orgA, projectAId, {
          folder: 's5-plan-two',
          issue: issueAId,
          files: secondFiles,
        })
      )
      const secondNoteItems = secondImport.items.filter((i) => i.kind === 'note')
      expect(secondNoteItems).toHaveLength(2)
      expect(secondNoteItems.every((i) => i.action === 'created')).toBe(true)

      // Re-importing Plan Two is idempotent (unchanged, no duplicate notes).
      const reimport = ok(
        await importPlanningFolder(orgA, projectAId, {
          folder: 's5-plan-two',
          issue: issueAId,
          files: secondFiles,
        })
      )
      const reimportNoteItems = reimport.items.filter((i) => i.kind === 'note')
      expect(reimportNoteItems).toHaveLength(2)
      expect(reimportNoteItems.every((i) => i.action === 'unchanged')).toBe(true)
    })

    it('S8, S9 & Orchestrator finding 1: accepting an Execution sets Brief closedAt; completed Run 1 + open Run 2 keeps Plan mutable; once all Runs finish, phase blocker resolution fails with 422 plan/completed', async () => {
      const run1 = ok(
        await runs.createRun(orgA, issueAId, {
          title: 'S8/S9 Run 1',
          planId: planAId,
          planRevisionId: planARevisionId,
        })
      ).run
      const brief1 = ok(
        await planService.createBrief(orgA, run1.id, {
          key: '01-s9-accept',
          title: 'Acceptable brief',
          bodyMarkdown: 'Body',
          phaseId: phase1Id,
          status: 'ready',
        })
      )
      const exec1 = await prisma.execution.create({
        data: {
          id: generateId('execution'),
          tenantId: tenantAId,
          runId: run1.id,
          role: 'implementer',
          status: 'running',
          startedAt: stamp,
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
      const join1 = ok(
        await executionService.joinBriefAttempt(orgA, brief1.id, {
          sessionId: exec1.id,
        })
      )
      // Complete execution so acceptance is allowed.
      await prisma.execution.update({
        where: { id: join1.execution.id },
        data: {
          status: 'completed',
          finishedAt: stamp + 10n,
          updatedAt: stamp + 10n,
        },
      })

      // S9: Accepting the Execution marks the Brief completed AND sets non-null closedAt!
      const accepted = ok(
        await executionService.acceptExecution(orgA, join1.execution.id, {
          acceptedByUserId: 'usr_reviewer',
        })
      )
      expect(accepted.accepted).toBe(true)
      const briefAfterAccept = await prisma.brief.findUniqueOrThrow({
        where: { id: brief1.id },
      })
      expect(briefAfterAccept.status).toBe('completed')
      expect(briefAfterAccept.closedAt).not.toBeNull()

      // Orchestrator finding 1: Create Run 2 (open), then mark Run 1 completed ->
      // Plan MUST stay mutable because Run 2 is open!
      const run2 = ok(
        await runs.createRun(orgA, issueAId, {
          title: 'Orch-1 Run 2 open',
          planId: planAId,
          planRevisionId: planARevisionId,
        })
      ).run
      await prisma.run.update({
        where: { id: run1.id },
        data: { status: 'completed', completedAt: stamp + 20n, updatedAt: stamp + 20n },
      })

      const phaseBlocker = ok(
        await planPhasesService.addNote(orgA, projectAId, planAId, phase2Id, {
          kind: 'blocker',
          bodyMarkdown: 'Phase 2 open blocker',
        })
      )
      const phase2Brief = ok(
        await planService.createPhaseBrief(orgA, phase2Id, {
          key: '02-orch1-mutable',
          title: 'Still mutable while Run 2 is open',
          bodyMarkdown: 'Body',
          status: 'ready',
        })
      )
      expect(phase2Brief.phaseId).toBe(phase2Id)

      // S8: Mark Run 2 completed too -> now Plan has completed Runs and NO open Runs ->
      // planPhasesService.resolveNote MUST fail inside $transaction with 422 plan/completed!
      await prisma.run.update({
        where: { id: run2.id },
        data: { status: 'completed', completedAt: stamp + 30n, updatedAt: stamp + 30n },
      })
      const blockedResolve = await planPhasesService.resolveNote(
        orgA,
        projectAId,
        planAId,
        phase2Id,
        phaseBlocker.id
      )
      expect(blockedResolve.error?.code).toBe('plan/completed')
      expect(blockedResolve.error?.httpStatus).toBe(422)
      const blockerRow = await prisma.phaseNote.findUniqueOrThrow({
        where: { id: phaseBlocker.id },
      })
      expect(blockerRow.resolvedAt).toBeNull()
    })

    const createRunningExecution = (runId: string, offset: bigint) =>
      prisma.execution.create({
        data: {
          id: generateId('execution'),
          tenantId: tenantAId,
          runId,
          role: 'implementer',
          status: 'running',
          startedAt: stamp + offset,
          createdAt: stamp + offset,
          updatedAt: stamp + offset,
        },
      })

    it('R3-B1: an unattached plain worker reaches only unattempted Briefs of its own Run, never a Brief another worker attempted (two orgs)', async () => {
      const run1 = ok(
        await runs.createRun(orgA, issueAId, {
          title: 'R3-B1 Run',
          planId: planAId,
          planRevisionId: planARevisionId,
        })
      ).run
      const attempted = ok(
        await planService.createBrief(orgA, run1.id, {
          key: '01-attempted',
          title: 'Attempted by W1',
          bodyMarkdown: 'W1 owns this',
          phaseId: phase1Id,
          status: 'ready',
        })
      )
      const fresh = ok(
        await planService.createBrief(orgA, run1.id, {
          key: '02-fresh',
          title: 'Fresh in the same Run',
          bodyMarkdown: 'Nobody started this',
          phaseId: phase2Id,
          status: 'ready',
        })
      )
      const w1 = await createRunningExecution(run1.id, 0n)
      ok(
        await executionService.joinBriefAttempt(orgA, attempted.id, {
          sessionId: w1.id,
        })
      )
      const w2 = await createRunningExecution(run1.id, 10n)
      const token = ok(await delegationService.issueDelegationToken(orgA, w2.id, {}))
      const authorize = (
        method: string,
        route: string,
        briefId: string,
        body: Record<string, unknown> = {}
      ) =>
        authorizeWorkerRequest({
          organizationId: orgA,
          token: token.token,
          method,
          route,
          params: { briefId },
          body,
        })
      const routes: [string, string, Record<string, unknown>][] = [
        ['GET', '/delivery/briefs/:briefId', {}],
        ['GET', '/delivery/briefs/:briefId/context', {}],
        ['POST', '/delivery/briefs/:briefId/notes', { kind: 'progress', bodyMarkdown: 'note' }],
        ['POST', '/delivery/briefs/:briefId/attempts', {}],
      ]
      for (const [method, route, body] of routes) {
        expect(await authorize(method, route, attempted.id, { ...body }), `live: ${method} ${route}`).toBe(false)
      }
      // A finished attempt by W1 does not open the Brief to W2 either.
      await prisma.execution.update({
        where: { id: w1.id },
        data: { status: 'failed', finishedAt: stamp + 50n, updatedAt: stamp + 50n },
      })
      for (const [method, route, body] of routes) {
        expect(await authorize(method, route, attempted.id, { ...body }), `finished: ${method} ${route}`).toBe(false)
      }
      // A Brief of its own Run that nobody attempted stays reachable on all four routes (no regression).
      for (const [method, route, body] of routes) {
        expect(await authorize(method, route, fresh.id, { ...body }), `fresh: ${method} ${route}`).toBe(true)
      }
      // An explicit Brief grant DOES let an unattached worker read and join an already-attempted Brief.
      const w3 = await createRunningExecution(run1.id, 20n)
      const explicitToken = ok(
        await delegationService.issueDelegationToken(orgA, w3.id, {
          briefId: attempted.id,
        })
      )
      expect(
        await authorizeWorkerRequest({
          organizationId: orgA,
          token: explicitToken.token,
          method: 'POST',
          route: '/delivery/briefs/:briefId/attempts',
          params: { briefId: attempted.id },
          body: {},
        })
      ).toBe(true)
      // Another org never sees either Brief.
      expect(
        await authorizeWorkerRequest({
          organizationId: orgB,
          token: token.token,
          method: 'GET',
          route: '/delivery/briefs/:briefId',
          params: { briefId: fresh.id },
          body: {},
        })
      ).toBe(false)
    })

    it('R3-B2 & R3-S5: createBrief, same-Run/cross-Run family moves and reversed-ID re-parenting race 20 times without a deadlock or a split family (two orgs)', async () => {
      // Put run2 on a second Issue so withRunTransaction(run1) and
      // withRunTransaction(run2) do not serialize on projects_issues and
      // genuinely contend on projects_briefs.
      const issueA2Id = generateId('issue')
      await createIssueFixture({
        data: {
          id: issueA2Id,
          tenantId: tenantAId,
          projectId: projectAId,
          number: 2,
          identifier: `OBA-R3-${randomUUID().slice(0, 4).toUpperCase()}-2`,
          title: 'Second issue for cross-Run race',
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
      const run1 = ok(
        await runs.createRun(orgA, issueAId, {
          title: 'R3-B2 Run 1',
          planId: planAId,
          planRevisionId: planARevisionId,
        })
      ).run
      const run2 = ok(
        await runs.createRun(orgA, issueA2Id, {
          title: 'R3-B2 Run 2',
          planId: planAId,
          planRevisionId: planARevisionId,
        })
      ).run
      const failures: string[] = []
      for (let round = 0; round < 20; round += 1) {
        const mk = async (key: string, parentBriefId?: string) =>
          ok(
            await planService.createBrief(orgA, run1.id, {
              key: `${key}-${round}`,
              title: key,
              bodyMarkdown: `${key} body`,
              status: 'ready',
              ...(parentBriefId ? { parentBriefId } : {}),
            })
          )
        const parent = await mk('r-parent')
        const otherParent = await mk('r-other')
        const mover = await mk('r-child', parent.id)
        const olderRoot = await mk('r-older')
        const newerRoot = await mk('r-newer')
        const sameRunJoiner = await createRunningExecution(run1.id, BigInt(100 + round))
        const crossRunMover = await createRunningExecution(run2.id, BigInt(1000 + round))
        const crossRunOldMover = await createRunningExecution(run2.id, BigInt(2000 + round))
        const settled = await Promise.allSettled([
          // Exact R3-B2 same-Run AB-BA race: createBrief(R1, parent) vs joinBriefAttempt(R1, parent)
          planService.createBrief(orgA, run1.id, {
            key: `r-new-${round}`,
            title: 'new child',
            bodyMarkdown: 'new child body',
            status: 'ready',
            parentBriefId: parent.id,
          }),
          executionService.joinBriefAttempt(orgA, parent.id, {
            sessionId: sameRunJoiner.id,
          }),
          // Cross-Run family move onto a separate Issue's Run (tests split family + lock order)
          executionService.joinBriefAttempt(orgA, parent.id, {
            sessionId: crossRunMover.id,
          }),
          // Multi-family re-parenting (S5)
          planService.updateBrief(orgA, mover.id, {
            parentBriefId: otherParent.id,
          }),
          // Reversed-ID re-parenting (olderRoot.id < newerRoot.id) racing a family move (S5)
          planService.updateBrief(orgA, olderRoot.id, {
            parentBriefId: newerRoot.id,
          }),
          executionService.joinBriefAttempt(orgA, olderRoot.id, {
            sessionId: crossRunOldMover.id,
          }),
        ])
        for (const result of settled) {
          if (result.status === 'rejected') failures.push(String(result.reason))
        }
        const rows = await prisma.brief.findMany({
          where: {
            tenantId: tenantAId,
            key: { endsWith: `-${round}` },
          },
        })
        const byId = new Map(rows.map((row) => [row.id, row]))
        for (const row of rows) {
          const parentRow = row.parentBriefId ? byId.get(row.parentBriefId) : null
          if (parentRow && parentRow.runId !== row.runId) {
            failures.push(`round ${round}: ${row.key} (${row.runId}) split from ${parentRow.key} (${parentRow.runId})`)
          }
        }
      }
      expect(failures).toEqual([])
      // Org B cannot retrieve any Brief created in Org A.
      const anyOrgABrief = await prisma.brief.findFirstOrThrow({
        where: { tenantId: tenantAId, key: 'r-parent-0' },
      })
      expect((await planService.retrieveBrief(orgB, anyOrgABrief.id)).error).not.toBeNull()
    }, 120_000)

    it('R3-S1: delegation token Brief/phase keys are tenant-composite and indexed, deleting the Brief or phase revokes instead of widening, and org B cannot be referenced', async () => {
      const unrun = ok(
        await planService.createPhaseBrief(orgA, phase1Id, {
          key: '01-token-target',
          title: 'Token target',
          bodyMarkdown: 'Unrun Brief a token names',
          status: 'ready',
        })
      )
      const run1 = ok(
        await runs.createRun(orgA, issueAId, {
          title: 'R3-S1 Run',
          planId: planAId,
          planRevisionId: planARevisionId,
        })
      ).run
      const briefWorker = await createRunningExecution(run1.id, 0n)
      const bothScopeWorker = await createRunningExecution(run1.id, 5n)
      const revokedHistoryWorker = await createRunningExecution(run1.id, 8n)
      const phaseWorker = await createRunningExecution(run1.id, 10n)
      const bystander = await createRunningExecution(run1.id, 20n)
      const briefToken = ok(
        await delegationService.issueDelegationToken(orgA, briefWorker.id, {
          briefId: unrun.id,
        })
      )
      // Token explicitly naming both briefId and its matching phaseId must also
      // be revoked on Brief delete (never widened to the whole phase).
      const bothScopeToken = ok(
        await delegationService.issueDelegationToken(orgA, bothScopeWorker.id, {
          briefId: unrun.id,
          phaseId: phase1Id,
        })
      )
      // An already-revoked historical token must never block deleting the Brief.
      const historicalToken = ok(
        await delegationService.issueDelegationToken(orgA, revokedHistoryWorker.id, {
          briefId: unrun.id,
        })
      )
      ok(await delegationService.revokeDelegationToken(orgA, historicalToken.id))
      const phaseToken = ok(
        await delegationService.issueDelegationToken(orgA, phaseWorker.id, {
          phaseId: phase2Id,
        })
      )
      const bystanderToken = ok(
        await delegationService.issueDelegationToken(orgA, bystander.id, {})
      )
      const rows = await prisma.delegationToken.findMany({
        where: { tenantId: tenantAId },
        orderBy: { createdAt: 'asc' },
      })
      const briefRow = rows.find((row) => row.id === briefToken.id)!
      const phaseRow = rows.find((row) => row.id === phaseToken.id)!
      // A Brief grant stores no phase derived from the Brief.
      expect(briefRow.briefId).toBe(unrun.id)
      expect(briefRow.phaseId).toBeNull()
      expect(phaseRow.phaseId).toBe(phase2Id)

      // Composite tenant foreign keys and indexes exist in Postgres.
      const constraints = await prisma.$queryRaw<{ conname: string; def: string }[]>`
        SELECT conname, pg_get_constraintdef(oid) AS def FROM pg_constraint
        WHERE conrelid = 'projects_delegation_tokens'::regclass AND contype = 'f'
          AND conname IN ('projects_delegation_tokens_tenant_id_brief_id_fkey','projects_delegation_tokens_tenant_id_phase_id_fkey')
        ORDER BY conname`
      expect(constraints.map((row) => row.def)).toEqual([
        expect.stringContaining('FOREIGN KEY (tenant_id, brief_id) REFERENCES projects_briefs(tenant_id, id)'),
        expect.stringContaining('FOREIGN KEY (tenant_id, phase_id) REFERENCES projects_plan_phases(tenant_id, id)'),
      ])
      const indexes = await prisma.$queryRaw<{ indexname: string }[]>`
        SELECT indexname FROM pg_indexes WHERE tablename = 'projects_delegation_tokens'
          AND indexname IN ('projects_delegation_tokens_tenant_id_brief_id_idx','projects_delegation_tokens_tenant_id_phase_id_idx')`
      expect(indexes).toHaveLength(2)

      // org B's Brief and phase cannot be named by an org A token.
      const planB = ok(
        await plansService.create(orgB, projectBId, {
          title: 'Org B plan',
          body: '# Org B plan',
        })
      )
      const foreignPhase = ok(
        await planPhasesService.createPhase(orgB, projectBId, planB.id, {
          number: 1,
          title: 'Org B phase',
        })
      )
      const foreignBrief = await prisma.brief.create({
        data: {
          id: generateId('brief'),
          tenantId: tenantBId,
          runId: null,
          phaseId: foreignPhase.id,
          key: '01-foreign',
          title: 'Foreign Brief',
          bodyMarkdown: 'org B',
          status: 'ready',
          position: 0,
          scopePaths: [],
          forbiddenPaths: [],
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
      await expect(
        prisma.$executeRaw`UPDATE projects_delegation_tokens SET brief_id = ${foreignBrief.id} WHERE id = ${bystanderToken.id}`
      ).rejects.toThrow()
      await expect(
        prisma.$executeRaw`UPDATE projects_delegation_tokens SET phase_id = ${foreignPhase.id} WHERE id = ${bystanderToken.id}`
      ).rejects.toThrow()

      // Deleting the Brief revokes every live token that named it (including one
      // that also stored phaseId), never widens it, and is not blocked by revoked history.
      expect((await planService.deleteBrief(orgA, unrun.id)).error).toBeNull()
      const afterBriefDelete = await prisma.delegationToken.findUniqueOrThrow({
        where: { id: briefToken.id },
      })
      expect(afterBriefDelete.briefId).toBeNull()
      expect(afterBriefDelete.revokedAt).not.toBeNull()
      expect(
        (await delegationService.verifyDelegationToken(orgA, briefToken.token)).error
      ).not.toBeNull()
      const afterBothDelete = await prisma.delegationToken.findUniqueOrThrow({
        where: { id: bothScopeToken.id },
      })
      expect(afterBothDelete.briefId).toBeNull()
      expect(afterBothDelete.revokedAt).not.toBeNull()
      expect(
        (await delegationService.verifyDelegationToken(orgA, bothScopeToken.token)).error
      ).not.toBeNull()
      const afterHistoricalDelete = await prisma.delegationToken.findUniqueOrThrow({
        where: { id: historicalToken.id },
      })
      expect(afterHistoricalDelete.briefId).toBeNull()
      expect(afterHistoricalDelete.revokedAt).not.toBeNull()

      // Deleting the phase revokes the token that named it.
      await prisma.planPhase.delete({ where: { id: phase2Id } })
      const afterPhaseDelete = await prisma.delegationToken.findUniqueOrThrow({
        where: { id: phaseToken.id },
      })
      expect(afterPhaseDelete.phaseId).toBeNull()
      expect(afterPhaseDelete.revokedAt).not.toBeNull()
      expect(
        (await delegationService.verifyDelegationToken(orgA, phaseToken.token)).error
      ).not.toBeNull()

      // Unrelated tokens stay live.
      const untouched = await prisma.delegationToken.findUniqueOrThrow({
        where: { id: bystanderToken.id },
      })
      expect(untouched.revokedAt).toBeNull()
    })

    it('R3-N1: a phase named next to a Brief must be that Brief\'s own phase, for the call\'s Brief and the Execution\'s bound Brief', async () => {
      const phaseOneBrief = ok(
        await planService.createPhaseBrief(orgA, phase1Id, {
          key: '01-n1',
          title: 'Phase one Brief',
          bodyMarkdown: 'n1',
          status: 'ready',
        })
      )
      const run1 = ok(
        await runs.createRun(orgA, issueAId, {
          title: 'R3-N1 Run',
          planId: planAId,
          planRevisionId: planARevisionId,
        })
      ).run
      const unattached = await createRunningExecution(run1.id, 0n)
      const mismatch = await delegationService.issueDelegationToken(
        orgA,
        unattached.id,
        { briefId: phaseOneBrief.id, phaseId: phase2Id }
      )
      expect(mismatch.error?.code).toBe('projects/delegation-capability-invalid')
      const matching = await delegationService.issueDelegationToken(
        orgA,
        unattached.id,
        { briefId: phaseOneBrief.id, phaseId: phase1Id }
      )
      expect(matching.error).toBeNull()

      const bound = await createRunningExecution(run1.id, 10n)
      const joined = ok(
        await executionService.joinBriefAttempt(orgA, phaseOneBrief.id, {
          sessionId: bound.id,
        })
      )
      const boundMismatch = await delegationService.issueDelegationToken(
        orgA,
        joined.execution.id,
        { phaseId: phase2Id }
      )
      expect(boundMismatch.error?.code).toBe('projects/delegation-capability-invalid')

      // A run-only Brief (phaseId: null) paired with any phaseId is also rejected.
      const runOnlyBrief = ok(
        await planService.createBrief(orgA, run1.id, {
          key: '02-run-only-n1',
          title: 'Run only',
          bodyMarkdown: 'No phase',
          status: 'ready',
        })
      )
      const runOnlyMismatch = await delegationService.issueDelegationToken(
        orgA,
        unattached.id,
        { briefId: runOnlyBrief.id, phaseId: phase1Id }
      )
      expect(runOnlyMismatch.error?.code).toBe('projects/delegation-capability-invalid')

      // verifyDelegationToken prefers the bound Execution's Brief phaseId over any
      // stale/mismatched phase_id persisted on the token row.
      const boundToken = ok(
        await delegationService.issueDelegationToken(orgA, joined.execution.id, {})
      )
      await prisma.delegationToken.update({
        where: { id: boundToken.id },
        data: { phaseId: phase2Id },
      })
      const verified = ok(
        await delegationService.verifyDelegationToken(orgA, boundToken.token)
      )
      expect(verified.briefId).toBe(phaseOneBrief.id)
      expect(verified.phaseId).toBe(phase1Id)
    })

    it('R3-S4: re-importing exported API Briefs (no leading newline, and headingless title) keeps Revision 1 with zero diff (two orgs)', async () => {
      const apiBrief = ok(
        await planService.createPhaseBrief(orgA, phase1Id, {
          key: '01-api-nolead',
          title: 'Phase One API Brief',
          bodyMarkdown: '# Phase One API Brief\n\nBody without leading newline.',
          scopePaths: ['apps/api/src/a.ts'],
          status: 'ready',
        })
      )
      const headinglessBrief = ok(
        await planService.createPhaseBrief(orgA, phase2Id, {
          key: '02-api-headingless',
          title: 'Headingless API export: special #1',
          bodyMarkdown: 'Body with no H1 heading at all.',
          scopePaths: ['apps/api/src/b.ts'],
          status: 'ready',
        })
      )
      // Export format written by formatBriefFile: single newline after closing `---`,
      // and front matter `title` when body lacks a matching H1 heading.
      const exportedApiBrief = [
        '---',
        'scopePaths:',
        '  - apps/api/src/a.ts',
        '---',
        '# Phase One API Brief',
        '',
        'Body without leading newline.',
      ].join('\n')
      const exportedHeadingless = [
        '---',
        'title: "Headingless API export: special #1"',
        'scopePaths:',
        '  - apps/api/src/b.ts',
        '---',
        'Body with no H1 heading at all.',
      ].join('\n')

      await prisma.plan.update({
        where: { id: planAId },
        data: { sourceRef: 'plan:r3-s4-roundtrip' },
      })
      const reimport = ok(
        await importPlanningFolder(orgA, projectAId, {
          folder: 'r3-s4-roundtrip',
          expectPlanId: planAId,
          files: [
            {
              path: 'manifest.json',
              content: JSON.stringify({ planId: planAId }),
            },
            {
              path: 'plan.md',
              content:
                '# One Brief Plan\n\n## Phases\n\n### Phase 1: Phase One\n\n### Phase 2: Phase Two\n',
            },
            { path: 'briefs/01-api-nolead.md', content: exportedApiBrief },
            { path: 'briefs/02-api-headingless.md', content: exportedHeadingless },
          ],
        })
      )
      expect(reimport.problems).toEqual([])
      const item1 = reimport.items.find((i) => i.path === 'briefs/01-api-nolead.md')
      const item2 = reimport.items.find((i) => i.path === 'briefs/02-api-headingless.md')
      expect(item1?.action).toBe('unchanged')
      expect(item2?.action).toBe('unchanged')

      const after1 = await prisma.brief.findUniqueOrThrow({ where: { id: apiBrief.id } })
      const after2 = await prisma.brief.findUniqueOrThrow({ where: { id: headinglessBrief.id } })
      expect(after1.currentRevision).toBe(1)
      expect(after1.bodyMarkdown).toBe('# Phase One API Brief\n\nBody without leading newline.')
      expect(after2.currentRevision).toBe(1)
      expect(after2.title).toBe('Headingless API export: special #1')
      expect(after2.bodyMarkdown).toBe('Body with no H1 heading at all.')
      // Org B cannot import into Org A's Plan.
      expect(
        (
          await importPlanningFolder(orgB, projectBId, {
            folder: 'r3-s4-cross-org',
            expectPlanId: planAId,
            files: [
              { path: 'manifest.json', content: JSON.stringify({ planId: planAId }) },
              { path: 'plan.md', content: '# Cross Org' },
            ],
          })
        ).error
      ).not.toBeNull()
    })

    it('R3-N2: two survivors advancing into one Run cannot keep a shared key or collide with another survivor latest_key (migration statement, real Postgres)', async () => {
      const migration = await readFile(
        new URL(
          '../../../../prisma/migrations/20261124120000_knowledge_data_model/migration.sql',
          import.meta.url
        ),
        'utf8'
      )
      const start = migration.indexOf('WITH latest AS (')
      const statement = migration.slice(start, migration.indexOf(';\n', start) + 1)
      expect(start).toBeGreaterThan(-1)
      const mkRun = async (title: string) =>
        ok(
          await runs.createRun(orgA, issueAId, {
            title,
            planId: planAId,
            planRevisionId: planARevisionId,
          })
        ).run
      const [r1, r2, r3] = [await mkRun('N2 1'), await mkRun('N2 2'), await mkRun('N2 3')]
      const mkBrief = (runId: string, phaseId: string | null, key: string) =>
        prisma.brief.create({
          data: {
            id: generateId('brief'),
            tenantId: tenantAId,
            runId,
            phaseId,
            key,
            title: key,
            bodyMarkdown: key,
            status: 'ready',
            position: 0,
            scopePaths: [],
            forbiddenPaths: [],
            createdAt: stamp,
            updatedAt: stamp,
          },
        })
      // Case 1: two survivors share current_key '01-shared-key' advancing into r3.
      const first = await mkBrief(r1.id, phase1Id, '01-shared-key')
      const second = await mkBrief(r2.id, phase2Id, '01-shared-key')
      // Case 2 (asymmetric): existing row in r3 holds '03-occupied', forcing third to
      // fall back to latest_key '03-asym', which equals fourth's current_key.
      await mkBrief(r3.id, null, '03-occupied')
      const third = await mkBrief(r1.id, null, '03-occupied')
      const fourth = await mkBrief(r2.id, null, '03-asym')
      await prisma.$transaction(async (tx) => {
        await tx.$executeRawUnsafe('CREATE TEMP TABLE brief_fold (id text, root_id text) ON COMMIT DROP')
        await tx.$executeRawUnsafe(
          'CREATE TEMP TABLE brief_revision_seed (root_id text, revision int, run_id text, step_id text, "key" text) ON COMMIT DROP'
        )
        await tx.$executeRawUnsafe(
          `INSERT INTO brief_fold VALUES
            ('folded-1', '${first.id}'),
            ('folded-2', '${second.id}'),
            ('folded-3', '${third.id}'),
            ('folded-4', '${fourth.id}')`
        )
        await tx.$executeRawUnsafe(
          `INSERT INTO brief_revision_seed VALUES
            ('${first.id}', 1, '${r3.id}', NULL, '01-latest-a'),
            ('${second.id}', 1, '${r3.id}', NULL, '01-latest-b'),
            ('${third.id}', 1, '${r3.id}', NULL, '03-asym'),
            ('${fourth.id}', 1, '${r3.id}', NULL, '04-safe')`
        )
        await tx.$executeRawUnsafe(statement)
      })
      const moved = await prisma.brief.findMany({
        where: { id: { in: [first.id, second.id, third.id, fourth.id] } },
        orderBy: { id: 'asc' },
      })
      expect(moved.every((row) => row.runId === r3.id)).toBe(true)
      expect(new Set(moved.map((row) => row.key)).size).toBe(4)
    })
  }
)
