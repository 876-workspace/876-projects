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
import { disconnectDb, prisma } from '../../../db/index.js'
import { getWorkStructurePreset } from '../../work-structure/presets.js'
import { listProjectDecisions } from '../delivery.decision-inbox.js'
import { updateDecisionReferences } from '../delivery.decision-references.js'
import { listScopedDecisions } from '../delivery.phase-service.js'
import { importPlanningFolder } from '../delivery.plan-import.js'
import { findOpenDecisionBlockersForBrief } from '../delivery.status-cascade.js'
import { getWorkContext } from '../delivery.work-context-service.js'

// Core answers who is an admin; nobody here is one.
vi.mock('../../../platform/workspace-membership.js', () => ({
  isWorkspaceAdmin: vi.fn().mockResolvedValue(false),
  isWorkspaceMember: vi.fn().mockResolvedValue(true),
}))

describe.runIf(process.env.PROJECTS_DELIVERY_DB_TESTS === '1')(
  'Phases of an imported Decision',
  () => {
    const at = BigInt(Math.floor(Date.now() / 1000))
    let tenantId: string
    let organizationId: string
    let projectId: string

    beforeEach(async () => {
      const suffix = randomUUID().replaceAll('-', '')
      tenantId = `prjten_${suffix}`
      organizationId = `org_${suffix}`
      projectId = `prj_${suffix}`
      await prisma.tenant.create({
        data: { id: tenantId, organizationId, createdAt: at, updatedAt: at },
      })
      await prisma.project.create({
        data: {
          id: projectId,
          tenantId,
          key: 'PHS',
          slug: `phs-${suffix}`,
          name: 'Phases',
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

    const plan = { path: 'plan.md', content: '# Uploads\n\n## Summary\n\nDo.' }
    const brief = (number: number, text = 'Do the work.') => ({
      path: `briefs/0${number}-step-${number}.md`,
      content: `# Step ${number}\n\n${text}`,
    })
    const decision = (number: number, head: string) => ({
      path: `decisions/D0${number}-choice-${number}.md`,
      content: `${head}# Choice ${number}\n\n## Decision\nChoose.`,
    })
    const phases = (value: string) => `---\nphases: ${value}\n---\n`

    async function run(
      files: { path: string; content: string }[],
      dryRun = false
    ) {
      const result = await importPlanningFolder(organizationId, projectId, {
        folder: 'uploads',
        files,
        dryRun,
      })
      expect(result.error).toBeNull()
      return result.data!
    }

    /** `decision number -> phase numbers (provenance)`, as stored. */
    async function links() {
      const [references, planPhases, decisions] = await Promise.all([
        prisma.decisionReference.findMany({
          where: { tenantId, targetType: 'phase' },
        }),
        prisma.planPhase.findMany({ where: { tenantId } }),
        prisma.decision.findMany({ where: { tenantId } }),
      ])
      return references
        .map((reference) => {
          const owner = decisions.find((d) => d.id === reference.decisionId)!
          const phase = planPhases.find((p) => p.id === reference.targetId)!
          return `${owner.title}:${phase.number}:${reference.provenance}`
        })
        .sort()
    }

    const phaseByNumber = (number: number) =>
      prisma.planPhase.findFirstOrThrow({ where: { tenantId, number } })

    it('links, then changes only the difference and keeps a hand-made link', async () => {
      const briefs = [brief(1, 'Follow D02.'), brief(2), brief(3)]
      const files = (first: string) => [
        plan,
        ...briefs,
        decision(1, phases(first)),
        decision(2, ''),
      ]

      const preview = await run(files('[1, 2]'), true)
      expect(
        preview.items.flatMap((item) => (item.phases ? [item.phases] : []))
      ).toEqual([
        { added: [1, 2], removed: [] },
        { added: [1], removed: [] },
      ])
      expect(await links()).toEqual([])

      await run(files('[1, 2]'))
      expect(await links()).toEqual([
        'Choice 1:1:imported',
        'Choice 1:2:imported',
        'Choice 2:1:imported',
      ])

      const first = await prisma.decision.findFirstOrThrow({
        where: { tenantId, title: 'Choice 1' },
      })
      const third = await phaseByNumber(3)
      await updateDecisionReferences(
        organizationId,
        first.id,
        {
          add: [
            { targetType: 'phase', targetId: third.id, relation: 'governs' },
          ],
        },
        { userId: 'usr_1', executionId: null }
      )

      const changed = await run(files('[2]'))
      expect(changed.items.find((item) => item.phases)).toMatchObject({
        action: 'updated',
        phases: { added: [], removed: [1] },
      })
      const after = [
        'Choice 1:2:imported',
        'Choice 1:3:native',
        'Choice 2:1:imported',
      ]
      expect(await links()).toEqual(after)

      const rows = () =>
        prisma.decisionReference.findMany({
          where: { tenantId },
          orderBy: { id: 'asc' },
        })
      const before = await rows()
      const again = await run(files('[2]'))
      expect(again.items.filter((item) => item.phases)).toEqual([])
      expect(
        again.items.filter((item) => item.kind === 'decision')
      ).toMatchObject([{ action: 'unchanged' }, { action: 'unchanged' }])
      expect(await rows()).toEqual(before)
    })

    it('reports a phase the plan does not have and imports the rest', async () => {
      const result = await run([plan, brief(1), decision(1, phases('[1, 9]'))])

      expect(
        result.problems.filter((p) => p.path.startsWith('decisions/'))
      ).toEqual([
        {
          path: 'decisions/D01-choice-1.md',
          message:
            'The plan has no Phase 9, so the Decision is not linked to it.',
        },
      ])
      expect(await links()).toEqual(['Choice 1:1:imported'])
    })

    it('keeps the links of the Briefs when the Decisions arrive without them', async () => {
      await run([plan, brief(1, 'Follow D01.'), brief(2)])
      await run([plan, decision(1, '')])
      expect(await links()).toEqual(['Choice 1:1:imported'])

      const again = await run([plan, decision(1, '')])
      expect(again.items.filter((item) => item.phases)).toEqual([])
      expect(await links()).toEqual(['Choice 1:1:imported'])
    })

    it('holds back only its phase with an open question, and lists both sides', async () => {
      const files = [
        plan,
        brief(1),
        brief(2),
        decision(1, ''),
        decision(2, `${phases('[1, 2]')}Status: agreed\n\n`),
      ]
      await run(files)
      // The question is opened in the file of a Decision that is already stored.
      await run(files.with(3, decision(1, `${phases('2')}Status: open\n\n`)))

      const [one, two] = [await phaseByNumber(1), await phaseByNumber(2)]
      const blockers = async (phaseId: string) => {
        const row = await prisma.brief.findFirstOrThrow({
          where: { tenantId, phaseId },
        })
        return findOpenDecisionBlockersForBrief(tenantId, row)
      }
      expect(await blockers(one.id)).toEqual([])
      expect((await blockers(two.id)).map((b) => b.title)).toEqual(['Choice 1'])

      const listed = await listScopedDecisions(organizationId, {
        phaseId: two.id,
      })
      expect(
        listed.data!.map((d) => [d.title, d.phases!.map((p) => p.number)])
      ).toEqual(
        expect.arrayContaining([
          ['Choice 1', [2]],
          ['Choice 2', [1, 2]],
        ])
      )
      expect(listed.data).toHaveLength(2)

      const inbox = await listProjectDecisions(organizationId, projectId, {
        status: ['proposed'],
      })
      expect(
        Object.fromEntries(inbox.data!.map((d) => [d.title, d.scope.label]))
      ).toEqual({
        'Choice 1': 'Phase 2 · Step 2',
        'Choice 2': 'Phases 1, 2',
      })

      const planId = two.planId
      const context = await getWorkContext(organizationId, { planId })
      expect(
        context.data!.phases.map((phase) =>
          phase.decisions.map((d) => d.title).sort()
        )
      ).toEqual([['Choice 2'], ['Choice 1', 'Choice 2']])
      // A phase's context leaves out a Decision that names other phases only.
      const focused = await getWorkContext(organizationId, { phaseId: one.id })
      expect(focused.data!.decisions.map((d) => [d.title, d.scope])).toEqual([
        ['Choice 2', 'phase'],
      ])
    })
  }
)
