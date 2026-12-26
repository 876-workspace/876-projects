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
import { importPlanningFolder } from '../delivery.plan-import.js'

// Core answers who is an admin; nobody here is one.
vi.mock('../../../platform/workspace-membership.js', () => ({
  isWorkspaceAdmin: vi.fn().mockResolvedValue(false),
  isWorkspaceMember: vi.fn().mockResolvedValue(true),
}))

describe.runIf(process.env.PROJECTS_DELIVERY_DB_TESTS === '1')(
  'Plan phases and their Issues',
  () => {
    const at = BigInt(Math.floor(Date.now() / 1000))
    let suffix: string
    let tenantId: string
    let organizationId: string
    let planProjectId: string
    let otherProjectId: string
    let number: number

    beforeEach(async () => {
      suffix = randomUUID().replaceAll('-', '')
      tenantId = `prjten_${suffix}`
      organizationId = `org_${suffix}`
      planProjectId = `prj_a_${suffix}`
      otherProjectId = `prj_b_${suffix}`
      number = 0
      await prisma.tenant.create({
        data: { id: tenantId, organizationId, createdAt: at, updatedAt: at },
      })
      for (const [id, key] of [
        [planProjectId, 'PLN'],
        [otherProjectId, 'OTH'],
      ] as const)
        await prisma.project.create({
          data: {
            id,
            tenantId,
            key,
            slug: `${key}-${suffix}`,
            name: key,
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

    async function issue(
      key: 'PLN' | 'OTH',
      status: 'in-progress' | 'done' = 'in-progress'
    ) {
      number += 1
      const identifier = `${key}-${number}`
      const id = `iss_${number}_${suffix}`
      await createIssueFixture({
        data: {
          id,
          tenantId,
          projectId: key === 'PLN' ? planProjectId : otherProjectId,
          number,
          identifier,
          title: `Issue ${number}`,
          status,
          workflowStateId: `wfs_${status}_${suffix}`,
          typeKey: 'task',
          workItemTypeId: `wit_${suffix}`,
          completedAt: status === 'done' ? at : null,
          createdAt: at,
          updatedAt: at,
        },
      })
      return { id, identifier }
    }

    const importPlan = (
      planIssue: string,
      phaseIssues: string[],
      canReadIssue: (id: string) => Promise<boolean> = async () => true
    ) =>
      importPlanningFolder(organizationId, planProjectId, {
        folder: 'phases',
        issue: planIssue,
        canReadIssue,
        files: [
          {
            path: 'plan.md',
            content: [
              '# Phase completion',
              '',
              '## Phases',
              '',
              '| Phase | Name | Issue |',
              '| --- | --- | --- |',
              `| 1 | Storage quota | ${phaseIssues.join(', ')} |`,
            ].join('\n'),
          },
          {
            path: 'briefs/01-storage-quota.md',
            content: '# Phase 01: Storage quota\n\nAdd the quota tables.',
          },
        ],
      })

    async function stored() {
      const phase = await prisma.planPhase.findFirstOrThrow({
        where: { tenantId },
        select: {
          id: true,
          status: true,
          updatedAt: true,
          issues: { select: { issueId: true } },
        },
      })
      const brief = await prisma.brief.findFirstOrThrow({
        where: { tenantId },
        select: { id: true, status: true, runId: true, updatedAt: true },
      })
      const step = await prisma.runStep.findFirstOrThrow({
        where: { tenantId },
        select: { id: true, status: true, updatedAt: true },
      })
      return { phase, brief, step }
    }

    const close = async (issueId: string) => {
      const result = await issues.update(organizationId, issueId, {
        status: 'done',
      })
      expect(result.error).toBeNull()
    }

    it('completes a phase only when its last open Issue is Done', async () => {
      const planIssue = await issue('PLN')
      const own = await issue('PLN')
      const other = await issue('OTH')
      const imported = await importPlan(planIssue.identifier, [
        own.identifier,
        other.identifier,
      ])
      expect(imported.error).toBeNull()
      expect((await stored()).phase.issues).toHaveLength(2)

      await close(own.id)
      expect((await stored()).phase.status).toBe('planned')
      expect((await stored()).brief.status).toBe('ready')

      await close(other.id)
      const after = await stored()
      expect(after.phase.status).toBe('done')
      expect(after.brief.status).toBe('completed')
      expect(after.step.status).toBe('completed')
    })

    it('keeps the ending of a failed Brief when the phase is completed', async () => {
      const planIssue = await issue('PLN')
      const own = await issue('PLN')
      await importPlan(planIssue.identifier, [own.identifier])
      const { brief } = await stored()
      await prisma.brief.update({
        where: { id: brief.id },
        data: { status: 'failed' },
      })

      await close(own.id)
      const after = await stored()
      expect(after.phase.status).toBe('done')
      expect(after.brief.status).toBe('failed')
    })

    it('does not link an Issue the importer may not read, or name it apart', async () => {
      const planIssue = await issue('PLN')
      const hidden = await issue('OTH')
      const imported = await importPlan(
        planIssue.identifier,
        [hidden.identifier, 'OTH-999'],
        async () => false
      )

      expect((await stored()).phase.issues).toEqual([])
      const lines = imported
        .data!.problems.map((problem) => problem.message)
        .filter((message) => message.startsWith('Issue OTH-'))
      expect(lines.map((line) => line.replace(/OTH-\d+/, 'key'))).toEqual([
        lines[0]!.replace(/OTH-\d+/, 'key'),
        lines[0]!.replace(/OTH-\d+/, 'key'),
      ])
    })

    it('completes at import a phase whose Issues are Done, once', async () => {
      const planIssue = await issue('PLN')
      const done = await issue('OTH', 'done')
      expect(
        (await importPlan(planIssue.identifier, [done.identifier])).error
      ).toBeNull()
      const first = await stored()
      expect(first.phase.status).toBe('done')
      expect(first.brief.status).toBe('completed')
      expect(first.step.status).toBe('completed')

      expect(
        (await importPlan(planIssue.identifier, [done.identifier])).error
      ).toBeNull()
      expect(await stored()).toEqual(first)
    })

    it('leaves a phase to the final report of its running worker', async () => {
      const planIssue = await issue('PLN')
      const own = await issue('PLN')
      await importPlan(planIssue.identifier, [own.identifier])
      const { brief } = await stored()
      await prisma.execution.create({
        data: {
          id: `agex_${suffix}`,
          tenantId,
          runId: brief.runId!,
          briefId: brief.id,
          role: 'implementer',
          status: 'running',
          createdAt: at,
          updatedAt: at,
        },
      })

      await close(own.id)

      const after = await stored()
      expect(after.phase.status).not.toBe('done')
      expect(after.brief.status).toBe('ready')
      expect(after.step.status).not.toBe('completed')
    })
  }
)
