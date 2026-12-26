import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { LIST_VIEW_PATHS } from '@876/projects/list-views'

import { prisma } from '../../../db/index.js'
import { getProjectProgressDrilldown } from '../../projects/index.js'
import { filter, listHarness } from './list-harness.js'

const ORG = 'org_delivery_lists'
const TENANT = 'ten_delivery_lists'
const OTHER_TENANT = 'ten_delivery_lists_other'
const NOW = Math.floor(Date.now() / 1000)
const at = { createdAt: NOW, updatedAt: NOW }
const base = { tenantId: TENANT, ...at }

/** The lists that are a tab of one Project and refuse to run without it. */
const PROJECT_LISTS = [
  'projects.plans',
  'projects.decisions',
  'projects.releases',
  'projects.verification',
] as const
const LISTS = [
  'projects.runs',
  'projects.execution-reports',
  'projects.reviews',
  ...PROJECT_LISTS,
  'projects.ai-models',
] as const

const { people, get, rows, checkViews, signIn } = listHarness(
  'delivery_lists',
  (list): Record<string, string> =>
    (PROJECT_LISTS as readonly string[]).includes(list)
      ? { project: 'prj_dl_open' }
      : {}
)

const has = (field: string, ...value: string[]) =>
  filter({ field, operator: 'has-any', value })

describe.skipIf(process.env.PROJECTS_PROJECT_DB_TESTS !== '1')(
  'delivery lists on views (PostgreSQL)',
  () => {
    async function clean() {
      const where = { tenantId: { in: [TENANT, OTHER_TENANT] } }
      await prisma.behaviourChange.deleteMany({ where })
      await prisma.verification.deleteMany({ where })
      await prisma.executionReport.deleteMany({ where })
      await prisma.usageObservation.deleteMany({ where })
      await prisma.execution.deleteMany({ where })
      await prisma.run.deleteMany({ where })
      await prisma.issue.deleteMany({ where })
      await prisma.workflowState.deleteMany({ where })
      await prisma.tenant.deleteMany({
        where: { id: { in: [TENANT, OTHER_TENANT] } },
      })
      await prisma.aiModel.deleteMany({
        where: { key: { startsWith: 'delivery-lists/' } },
      })
      await prisma.aiProvider.deleteMany({ where: { key: 'delivery-lists' } })
      await prisma.aiOrganization.deleteMany({
        where: { key: 'delivery-lists' },
      })
    }

    const run = (
      id: string,
      issue: string,
      number: number,
      data: Record<string, unknown> = {}
    ) =>
      prisma.run.create({
        data: {
          id: `run_dl_${id}`,
          ...base,
          issueId: `iss_dl_${issue}`,
          projectId: `prj_dl_${issue === 'secret' ? 'secret' : 'open'}`,
          number,
          title: `Run ${id}`,
          status: 'completed',
          targets: [],
          createdAt: NOW - number,
          ...data,
        },
      })

    const execution = (
      id: string,
      runId: string,
      data: Record<string, unknown> = {}
    ) =>
      prisma.execution.create({
        data: {
          id: `exe_dl_${id}`,
          ...base,
          runId: `run_dl_${runId}`,
          role: 'implementer',
          status: 'completed',
          ...data,
        },
      })

    beforeEach(signIn)

    beforeAll(async () => {
      await clean()
      await prisma.tenant.createMany({
        data: [
          { id: TENANT, organizationId: ORG, ...at },
          { id: OTHER_TENANT, organizationId: `${ORG}_other`, ...at },
        ],
      })
      await prisma.project.createMany({
        data: ['open', 'secret'].map((id) => ({
          id: `prj_dl_${id}`,
          name: `Project ${id}`,
          key: `D${id.toUpperCase()}`,
          slug: id,
          status: 'active',
          visibility: id === 'secret' ? 'private' : 'organization',
          ...base,
        })),
      })
      await prisma.workflowState.createMany({
        data: ['started', 'canceled'].map((category) => ({
          id: `wfs_dl_${category}`,
          key: category,
          name: category,
          category,
          color: 'gray',
          ...base,
        })),
      })
      await prisma.issue.createMany({
        data: (
          [
            ['one', 'open', 'started', null],
            ['two', 'open', 'started', null],
            ['gone', 'open', 'started', NOW],
            ['canceled', 'open', 'canceled', null],
            ['secret', 'secret', 'started', null],
          ] as const
        ).map(([id, project, state, deletedAt], index) => ({
          id: `iss_dl_${id}`,
          projectId: `prj_dl_${project}`,
          number: index + 1,
          identifier: `DL-${index + 1}`,
          title: `Issue ${id}`,
          workflowStateId: `wfs_dl_${state}`,
          deletedAt,
          ...base,
        })),
      })

      await run('running', 'one', 1, {
        status: 'implementing',
        createdByUserId: people.member.userId,
        startedAt: NOW - 60,
      })
      await run('done', 'one', 2, {
        startedAt: NOW - 100,
        completedAt: NOW - 40,
      })
      await run('failed', 'two', 3, { status: 'failed' })
      await run('worker', 'two', 4)
      await run('stopped', 'two', 5, { status: 'canceled' })
      await run('gone', 'gone', 6)
      await run('secret', 'secret', 7)

      await execution('lead', 'running', {
        status: 'running',
        harnessKey: 'claude-code',
        modelKey: 'delivery-lists/new',
      })
      await execution('helper', 'running', {
        parentExecutionId: 'exe_dl_lead',
        harnessKey: 'codex',
      })
      await execution('broken', 'worker', { status: 'failed' })
      await execution('stopped', 'stopped', { status: 'failed' })
      await execution('secret', 'secret', { harnessKey: 'cursor' })

      await prisma.executionReport.createMany({
        data: (
          [
            ['final', 'lead', 'final', 'completed'],
            ['partial', 'helper', 'partial', null],
            ['secret', 'secret', 'final', 'completed'],
          ] as const
        ).map(([id, from, status, result], index) => ({
          id: `rep_dl_${id}`,
          executionId: `exe_dl_${from}`,
          sequence: 1,
          kind: 'implementation',
          title: `Report ${id}`,
          bodyMarkdown: 'Body',
          status,
          result,
          submittedAt: NOW - index,
          ...base,
        })),
      })

      await prisma.verification.createMany({
        data: (
          [
            ['old', 'done', 'passed', 1],
            ['bad', 'done', 'failed', 3],
            ['stopped', 'stopped', 'pending', 5],
            ['secret', 'secret', 'pending', 6],
          ] as const
        ).map(([id, runId, status, age]) => ({
          id: `ver_dl_${id}`,
          runId: `run_dl_${runId}`,
          name: `Check ${id}`,
          kind: 'test',
          status,
          ...base,
          updatedAt: NOW - age,
        })),
      })
      await prisma.issueAcceptanceCriterion.createMany({
        data: (
          [
            ['first', 'one', 'pending', 0],
            ['second', 'two', 'passed', 2],
            ['third', 'two', 'waived', 4],
            ['canceled', 'canceled', 'pending', 5],
          ] as const
        ).map(([id, issue, status, age]) => ({
          id: `iac_dl_${id}`,
          issueId: `iss_dl_${issue}`,
          description: `Criterion ${id}`,
          status,
          ...base,
          updatedAt: NOW - age,
        })),
      })

      await prisma.goal.create({
        data: {
          id: 'gol_dl_one',
          projectId: 'prj_dl_open',
          key: 'ONE',
          name: 'Goal one',
          status: 'open',
          ...base,
        },
      })
      await prisma.plan.createMany({
        data: (
          [
            ['active', 'project', 'active'],
            ['unset', 'issue-plan', null],
            ['step', 'phase-brief', 'active'],
          ] as const
        ).map(([id, kind, status]) => ({
          id: `pln_dl_${id}`,
          projectId: 'prj_dl_open',
          key: id,
          title: `Plan ${id}`,
          kind,
          status,
          ...base,
        })),
      })
      await prisma.planAssociation.createMany({
        data: (
          [
            ['project', 'primary_plan', 'project', 'prj_dl_open'],
            ['goal', 'supports', 'goal', 'gol_dl_one'],
          ] as const
        ).map(([id, relation, targetType, targetId]) => ({
          id: `pll_dl_${id}`,
          tenantId: TENANT,
          projectId: 'prj_dl_open',
          planId: 'pln_dl_active',
          relation,
          targetType,
          targetId,
          createdAt: NOW,
        })),
      })

      await prisma.decision.createMany({
        data: (
          [
            ['project', 'proposed', { projectId: 'prj_dl_open', number: 1 }],
            ['run', 'accepted', { runId: 'run_dl_done' }],
            ['plan', 'rejected', { planId: 'pln_dl_active' }],
            ['secret', 'proposed', { projectId: 'prj_dl_secret', number: 1 }],
            ['secret-run', 'proposed', { runId: 'run_dl_secret' }],
          ] as const
        ).map(([id, status, place]) => ({
          id: `dec_dl_${id}`,
          title: `Decision ${id}`,
          bodyMarkdown: 'Because.',
          status,
          ...place,
          ...base,
        })),
      })

      await prisma.softwareEntity.createMany({
        data: ['open', 'secret'].map((id) => ({
          id: `ent_dl_${id}`,
          projectId: `prj_dl_${id}`,
          key: id,
          name: `Unit ${id}`,
          kind: 'package',
          ...base,
        })),
      })
      await prisma.releaseUnit.createMany({
        data: ['open', 'secret'].map((id) => ({
          id: `rlu_dl_${id}`,
          projectId: `prj_dl_${id}`,
          softwareEntityId: `ent_dl_${id}`,
          tagPrefix: id,
          ...base,
        })),
      })
      await prisma.release.createMany({
        data: (
          [
            ['draft', 'open', 'draft'],
            ['candidate', 'open', 'candidate'],
            ['released', 'open', 'released'],
            ['withdrawn', 'open', 'withdrawn'],
            ['secret', 'secret', 'released'],
          ] as const
        ).map(([id, project, status], index) => ({
          id: `rel_dl_${id}`,
          projectId: `prj_dl_${project}`,
          releaseUnitId: `rlu_dl_${project}`,
          name: `Release ${id}`,
          version: `0.${index}.0`,
          status,
          ...base,
        })),
      })

      await prisma.behaviourChange.createMany({
        data: (
          [
            ['open', 'open', null],
            ['read', 'open', NOW],
            ['secret', 'secret', null],
          ] as const
        ).map(([id, project, reviewedAt]) => ({
          id: `bhc_dl_${id}`,
          projectId: `prj_dl_${project}`,
          category: 'changed',
          summary: `Change ${id}`,
          reviewedAt,
          reviewedByUserId: reviewedAt ? people.admin.userId : null,
          ...base,
        })),
      })

      await prisma.aiProvider.create({
        data: {
          id: 'aip_dl',
          key: 'delivery-lists',
          name: 'Delivery lists',
          ...at,
        },
      })
      await prisma.aiOrganization.create({
        data: {
          id: 'aio_dl',
          key: 'delivery-lists',
          name: 'Delivery lists',
          ...at,
        },
      })
      for (const [id, lifecycle, capabilities] of [
        ['new', 'active', { toolCall: true }],
        ['silent', 'active', undefined],
        ['old', 'retired', { toolCall: false }],
      ] as const)
        await prisma.aiModel.create({
          data: {
            id: `aim_dl_${id}`,
            key: `delivery-lists/${id}`,
            name: `Delivery model ${id}`,
            providerKey: 'delivery-lists',
            developerOrgKey: 'delivery-lists',
            aliases: [],
            lifecycle,
            capabilities,
            ...at,
          },
        })
    })

    afterAll(clean)

    it.each(LISTS)(
      '%s runs every standard view, its counts and fields',
      async (list) => void (await checkViews(list))
    )

    it.each(LISTS)('%s belongs to its organization', async (list) => {
      const response = await get('stranger', LIST_VIEW_PATHS[list], {
        view: 'system:all',
        project: 'prj_dl_open',
      })
      expect([400, 403]).toContain(response.status)
    })

    it.each([
      'projects.runs',
      'projects.execution-reports',
      'projects.reviews',
    ] as const)('%s keeps private Projects private', async (list) => {
      const mine = await rows(list, {}, 'member')
      expect(mine.ids.length).toBeGreaterThan(0)
      expect(JSON.stringify(mine.items)).not.toContain('secret')
      expect(JSON.stringify((await rows(list)).items)).toContain('secret')

      const asked = await rows(
        list,
        { filter: has('project', 'prj_dl_secret') },
        'member'
      )
      expect(asked.ids).toEqual([])
      const scoped = await get('member', LIST_VIEW_PATHS[list], {
        view: 'system:all',
        project: 'prj_dl_secret',
      })
      expect(scoped.status).toBe(404)
      // The choices of its filters name nothing from there either.
      const fields = await get('member', `${LIST_VIEW_PATHS[list]}/view-fields`)
      expect(JSON.stringify(fields.body)).not.toContain('cursor')
    })

    it.each(PROJECT_LISTS)('%s stays inside its Project', async (list) => {
      const inside = await rows(list, { limit: '100' })
      expect(inside.ids.length).toBeGreaterThan(0)
      expect(JSON.stringify(inside.items)).not.toContain('secret')
      const path = LIST_VIEW_PATHS[list]
      const view = 'system:all'
      expect((await get('admin', path, { view })).status).toBe(404)
      expect(
        (await get('member', path, { view, project: 'prj_dl_secret' })).status
      ).toBe(404)
    })

    it('leaves out Runs of deleted Issues and finds what needs attention', async () => {
      expect((await rows('projects.runs')).ids).toEqual([
        'run_dl_running',
        'run_dl_done',
        'run_dl_failed',
        'run_dl_worker',
        'run_dl_stopped',
        'run_dl_secret',
      ])
      // The check that failed is on a finished Run; a canceled one is settled.
      expect(
        (await rows('projects.runs', { view: 'system:needs-attention' })).ids
      ).toEqual(['run_dl_done', 'run_dl_failed', 'run_dl_worker'])
    })

    it('shows the agent that leads a Run and finds Runs by any agent', async () => {
      const { ids, items } = await rows('projects.runs', {
        filter: has('harness', 'codex'),
      })
      expect(ids).toEqual(['run_dl_running'])
      expect(items[0]).toMatchObject({
        projectName: 'Project open',
        agent: { harness: 'claude-code' },
        workerCount: 1,
      })
      const done = await rows('projects.runs', { q: 'Run done' })
      expect(done.items[0]).toMatchObject({
        durationSeconds: 60,
        checks: { total: 2, failed: 1 },
      })
    })

    it('gives a pull request of the Issue alone to its newest Run', async () => {
      await prisma.repository.create({
        data: { id: 'rep_dl', name: 'repo', ...base },
      })
      for (const [number, runId] of [
        [1, 'run_dl_running'],
        [2, null],
      ] as const) {
        const url = `https://example.test/pr/${number}`
        await prisma.codePullRequest.create({
          data: {
            id: `cpr_dl_${number}`,
            repositoryId: 'rep_dl',
            number,
            url,
            lastEventAt: NOW,
            ...base,
          },
        })
        await prisma.workItemDevelopmentLink.create({
          data: {
            id: `dvl_dl_${number}`,
            workItemId: 'iss_dl_one',
            kind: 'pull-request',
            url,
            externalId: `pr-${number}`,
            runId,
            codePullRequestId: `cpr_dl_${number}`,
            ...base,
          },
        })
      }
      const { items } = await rows('projects.runs')
      const linked = new Map(
        items.map((run) => [run.id, run.pullRequests.map((pr) => pr.number)])
      )
      expect(linked.get('run_dl_running')).toEqual([1])
      expect(linked.get('run_dl_done')).toEqual([2])
      expect(linked.get('run_dl_failed')).toEqual([])
    })

    it('reads named rows again, but never ones the caller may not see', async () => {
      const again = await rows(
        'projects.runs',
        {
          ids: 'run_dl_done,run_dl_secret,run_dl_gone',
          view: 'system:running',
        },
        'member'
      )
      expect(again.ids).toEqual(['run_dl_done'])
    })

    it('pages a long list both ways', async () => {
      const all = (await rows('projects.runs')).ids
      const first = await rows('projects.runs', { limit: '2' })
      expect(first).toMatchObject({ ids: all.slice(0, 2), hasMore: true })
      const second = await rows('projects.runs', {
        limit: '2',
        starting_after: all[1]!,
      })
      expect(second).toMatchObject({ ids: all.slice(2, 4), hasMore: true })
      const last = await rows('projects.runs', {
        limit: '2',
        starting_after: all[3]!,
      })
      expect(last).toMatchObject({ ids: all.slice(4), hasMore: false })
      const back = await rows('projects.runs', {
        limit: '2',
        ending_before: all[4]!,
      })
      expect(back).toMatchObject({ ids: all.slice(2, 4), hasMore: true })
    })

    it('reads criteria and checks as one list, newest first', async () => {
      const order = [
        'iac_dl_first',
        'ver_dl_old',
        'iac_dl_second',
        'ver_dl_bad',
        'iac_dl_third',
      ]
      expect((await rows('projects.verification')).ids).toEqual(order)
      const next = await rows('projects.verification', {
        limit: '2',
        starting_after: order[1]!,
      })
      expect(next).toMatchObject({ ids: order.slice(2, 4), hasMore: true })
      expect((await rows('projects.verification', { q: 'check' })).ids).toEqual(
        ['ver_dl_old', 'ver_dl_bad']
      )
      expect(
        (
          await rows('projects.verification', {
            filter: filter({
              field: 'kind',
              operator: 'is-any-of',
              value: ['criterion'],
            }),
          })
        ).ids
      ).toEqual(['iac_dl_first', 'iac_dl_second', 'iac_dl_third'])
    })

    it.each([
      ['waiting', 'pending'],
      ['failed', 'failed'],
    ])(
      'shows as many %s rows as the progress of the Project',
      async (view, bucket) => {
        const progress = await getProjectProgressDrilldown(
          TENANT,
          'prj_dl_open',
          'verification',
          bucket
        )
        const page = await rows('projects.verification', {
          view: `system:${view}`,
        })
        expect(page.ids).toHaveLength(progress.data!.count)
      }
    )

    it('reads a plan without a status as a draft, and links its goals', async () => {
      const drafts = await rows('projects.plans', { view: 'system:draft' })
      expect(drafts.ids).toEqual(['pln_dl_unset'])
      const { ids, items } = await rows('projects.plans', {
        filter: has('goal', 'gol_dl_one'),
      })
      expect(ids).toEqual(['pln_dl_active'])
      expect(items[0]).toMatchObject({
        primary: true,
        goals: [{ id: 'gol_dl_one', name: 'Goal one' }],
      })
    })

    it('counts the decisions made in the Runs and plans of a Project', async () => {
      const page = await rows('projects.decisions')
      expect(page.ids.sort()).toEqual([
        'dec_dl_plan',
        'dec_dl_project',
        'dec_dl_run',
      ])
    })

    it('counts a model without a record of an ability as without it', async () => {
      const named = { q: 'Delivery model' }
      const tools = (value: boolean) =>
        rows('projects.ai-models', {
          ...named,
          filter: filter({ field: 'tools', operator: 'is', value }),
        })
      expect((await tools(true)).ids).toEqual(['aim_dl_new'])
      expect((await tools(false)).ids.sort()).toEqual([
        'aim_dl_old',
        'aim_dl_silent',
      ])
      expect(
        (await rows('projects.ai-models', { ...named, view: 'system:active' }))
          .ids
      ).toEqual(['aim_dl_silent', 'aim_dl_new'])
    })
  }
)
