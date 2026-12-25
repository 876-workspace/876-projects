import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { HumanPrincipal } from '@876/projects/teams'

const queries = vi.hoisted(() => ({ count: 0 }))
vi.mock('../../../db/index.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../db/index.js')>()
  // Counts every Prisma operation, raw queries included, to prove the
  // overview query count does not depend on how much data exists.
  const counted = actual.prisma.$extends({
    query: {
      async $allOperations({ args, query }) {
        queries.count += 1
        return query(args)
      },
    },
  })
  return { ...actual, prisma: counted }
})
vi.mock('../../../platform/team-identity.js', async (importOriginal) => ({
  ...(await importOriginal<
    typeof import('../../../platform/team-identity.js')
  >()),
  loadCoreTeamPeople: vi.fn(async () => people),
}))

import { prisma } from '../../../db/index.js'
import { generateId } from '../../../platform/ids.js'
import * as labels from '../../labels/index.js'
import * as teams from '../../teams/teams.service.js'
import * as tenants from '../../tenants/index.js'
import { getProjectOverview } from '../project-overview.service.js'
import {
  getProjectProgress,
  getProjectProgressDrilldown,
  getProjectProgressHistory,
  getProjectProgressMany,
} from '../project-progress.service.js'
import * as service from '../projects.service.js'

const people = [
  {
    membershipId: 'mem_lead_1',
    userId: 'usr_lead_1',
    organizationRole: 'member',
    status: 'active',
    memberType: 'member',
    projectsAccess: true,
    permissions: ['projects.edit'],
  },
  {
    membershipId: 'mem_lead_2',
    userId: 'usr_lead_2',
    organizationRole: 'member',
    status: 'active',
    memberType: 'member',
    projectsAccess: true,
    permissions: ['projects.edit'],
  },
]

const orgA = 'org_project_foundations_a'
const orgB = 'org_project_foundations_b'
const now = Math.floor(Date.now() / 1000)
const DAY = 86_400
let tenantA = ''
let tenantB = ''
let projectA = ''
let projectB = ''
let sequence = 0
const state: Record<string, string> = {}

async function newProject(tenantId: string, key: string) {
  const id = generateId('project')
  await prisma.project.create({
    data: {
      id,
      tenantId,
      name: key,
      key,
      slug: key.toLowerCase(),
      createdAt: BigInt(now),
      updatedAt: BigInt(now),
    },
  })
  return id
}

type IssueSeed = {
  tenantId: string
  projectId: string
  state: string
  estimate?: number
  teamId?: string
  createdAt?: number
  completedAt?: number
  canceledAt?: number
  deletedAt?: number
}
async function newIssue(seed: IssueSeed) {
  sequence += 1
  const id = generateId('issue')
  await prisma.issue.create({
    data: {
      id,
      tenantId: seed.tenantId,
      projectId: seed.projectId,
      teamId: seed.teamId,
      number: sequence,
      identifier: `PF-${seed.tenantId.slice(-6)}-${sequence}`,
      title: `Issue ${sequence}`,
      status: seed.state,
      workflowStateId: state[`${seed.tenantId}:${seed.state}`]!,
      estimate: seed.estimate,
      createdAt: BigInt(seed.createdAt ?? now),
      updatedAt: BigInt(now),
      completedAt: seed.completedAt ? BigInt(seed.completedAt) : null,
      canceledAt: seed.canceledAt ? BigInt(seed.canceledAt) : null,
      deletedAt: seed.deletedAt ? BigInt(seed.deletedAt) : null,
    },
  })
  return id
}

async function newRun(
  tenantId: string,
  projectId: string,
  issueId: string,
  status: string
) {
  sequence += 1
  const id = generateId('run')
  await prisma.run.create({
    data: {
      id,
      tenantId,
      projectId,
      issueId,
      number: sequence,
      title: `Run ${sequence}`,
      status,
      targets: [],
      createdAt: BigInt(now),
      updatedAt: BigInt(now),
    },
  })
  return id
}

async function newCheck(tenantId: string, runId: string, status: string) {
  await prisma.verification.create({
    data: {
      id: generateId('verification'),
      tenantId,
      runId,
      name: `check ${status}`,
      kind: 'test',
      status,
      createdAt: BigInt(now),
      updatedAt: BigInt(now),
    },
  })
}

async function newCriterion(tenantId: string, issueId: string, status: string) {
  await prisma.issueAcceptanceCriterion.create({
    data: {
      id: generateId('acceptanceCriterion'),
      tenantId,
      issueId,
      description: `criterion ${status}`,
      status,
      createdAt: BigInt(now),
      updatedAt: BigInt(now),
    },
  })
}

describe.runIf(process.env.PROJECTS_PROJECT_DB_TESTS === '1')(
  'Project foundations in PostgreSQL',
  () => {
    beforeAll(async () => {
      for (const org of [orgA, orgB]) {
        // Team audit events restrict Team deletion, so clear them first.
        const stale = await prisma.tenant.findFirst({
          where: { organizationId: org },
          select: { id: true },
        })
        if (stale)
          await prisma.teamAuditEvent.deleteMany({
            where: { tenantId: stale.id },
          })
        await prisma.tenant.deleteMany({ where: { organizationId: org } })
      }
      tenantA = (await tenants.ensure(orgA, { onboarding: true })).data!.id
      tenantB = (await tenants.ensure(orgB, { onboarding: true })).data!.id
      for (const tenantId of [tenantA, tenantB]) {
        const states = await prisma.workflowState.findMany({
          where: { tenantId },
        })
        const byCategory = (category: string) =>
          states.find((entry) => entry.category === category)!.id
        state[`${tenantId}:backlog`] = byCategory('backlog')
        state[`${tenantId}:started`] = byCategory('started')
        state[`${tenantId}:completed`] = byCategory('completed')
        state[`${tenantId}:done`] = byCategory('completed')
        state[`${tenantId}:todo`] = byCategory('unstarted')
        state[`${tenantId}:canceled`] = byCategory('canceled')
      }
      projectA = await newProject(tenantA, 'PFA')
      projectB = await newProject(tenantB, 'PFB')
    })
    afterAll(async () => {
      for (const id of [tenantA, tenantB])
        if (id) {
          await prisma.teamAuditEvent.deleteMany({ where: { tenantId: id } })
          await prisma.tenant.delete({ where: { id } })
        }
    })

    describe('progress', () => {
      let canceledIssue = ''
      beforeAll(async () => {
        await newIssue({
          tenantId: tenantA,
          projectId: projectA,
          state: 'completed',
          estimate: 3,
          createdAt: now - 10 * DAY,
          completedAt: now - 2 * DAY,
        })
        await newIssue({
          tenantId: tenantA,
          projectId: projectA,
          state: 'completed',
          createdAt: now - 10 * DAY,
          completedAt: now - 5 * DAY,
        })
        await newIssue({
          tenantId: tenantA,
          projectId: projectA,
          state: 'started',
          estimate: 5,
          createdAt: now - 3 * DAY,
        })
        await newIssue({
          tenantId: tenantA,
          projectId: projectA,
          state: 'backlog',
          estimate: 2,
        })
        canceledIssue = await newIssue({
          tenantId: tenantA,
          projectId: projectA,
          state: 'canceled',
          estimate: 8,
          createdAt: now - 10 * DAY,
          canceledAt: now - DAY,
        })
        await newIssue({
          tenantId: tenantA,
          projectId: projectA,
          state: 'backlog',
          deletedAt: now,
        })
        const live = await newIssue({
          tenantId: tenantA,
          projectId: projectA,
          state: 'started',
        })
        const run1 = await newRun(tenantA, projectA, live, 'implementing')
        await newRun(tenantA, projectA, live, 'planning')
        const done = await newRun(tenantA, projectA, live, 'completed')
        await newRun(tenantA, projectA, live, 'failed')
        const canceledRun = await newRun(tenantA, projectA, live, 'canceled')
        await newCheck(tenantA, done, 'passed')
        await newCheck(tenantA, run1, 'pending')
        await newCheck(tenantA, run1, 'failed')
        await newCheck(tenantA, run1, 'skipped')
        await newCheck(tenantA, canceledRun, 'passed')
        await newCriterion(tenantA, live, 'passed')
        await newCriterion(tenantA, live, 'pending')
        await newCriterion(tenantA, canceledIssue, 'pending')
        await prisma.reconciliationObligation.createMany({
          data: ['pending', 'fulfilled', 'fulfilled'].map((status, index) => ({
            id: `obl_${tenantA}_${index}`,
            tenantId: tenantA,
            organizationId: orgA,
            projectId: projectA,
            runId: done,
            sourceRef: `src-${index}`,
            fingerprint: `fp-${index}`,
            payload: {},
            status,
            nextAttemptAt: BigInt(now),
            createdAt: BigInt(now),
            updatedAt: BigInt(now),
          })),
        })
        await prisma.docsPage.createMany({
          data: [
            ['stale', 'a'],
            ['verified', 'b'],
          ].map(([unitStatus, key]) => ({
            id: generateId('docsPage'),
            tenantId: tenantA,
            projectId: projectA,
            key: key!,
            title: `Page ${key}`,
            mode: 'reference',
            audience: 'developer',
            unitKind: 'module',
            unitKey: key,
            unitStatus,
            createdAt: BigInt(now),
            updatedAt: BigInt(now),
          })),
        })
      })

      it('derives every dimension and excludes canceled and deleted records', async () => {
        const progress = await getProjectProgress(tenantA, projectA)
        expect(progress).toMatchObject({
          object: 'projects.project-progress',
          schemaVersion: 1,
          projectId: projectA,
          work: {
            total: 6 - 1, // 2 completed, 2 started, 1 backlog; canceled and deleted out
            completed: 2,
            started: 2,
            notStarted: 1,
            canceled: 1,
            countRatio: 2 / 5,
            estimate: { total: 10, completed: 3, unestimated: 2, ratio: 0.3 },
          },
          runs: { active: 2, completed: 1, failed: 1 },
          verification: {
            verified: 2,
            pending: 2,
            failed: 1,
            checks: { verified: 1, pending: 1, failed: 1, skipped: 1 },
            criteria: { verified: 1, pending: 1, failed: 0 },
          },
          // Neither page has published content, including the verified page.
          documentation: { current: 2, pending: 3 },
        })
      })

      it('reports no data as a null ratio, never 0 percent', async () => {
        const empty = await newProject(tenantA, 'PFEMPTY')
        const progress = await getProjectProgress(tenantA, empty)
        expect(progress!.work).toMatchObject({
          total: 0,
          countRatio: null,
          estimate: { ratio: null },
        })
      })

      it('drilldown lists equal the summary counts for every bucket', async () => {
        const progress = (await getProjectProgress(tenantA, projectA))!
        const expectations: [
          'work' | 'runs' | 'verification' | 'documentation',
          string,
          number,
        ][] = [
          ['work', 'completed', progress.work.completed],
          ['work', 'started', progress.work.started],
          ['work', 'notStarted', progress.work.notStarted],
          ['work', 'canceled', progress.work.canceled],
          ['runs', 'active', progress.runs.active],
          ['runs', 'completed', progress.runs.completed],
          ['runs', 'failed', progress.runs.failed],
          ['verification', 'verified', progress.verification.verified],
          ['verification', 'pending', progress.verification.pending],
          ['verification', 'failed', progress.verification.failed],
          ['documentation', 'current', progress.documentation.current],
          ['documentation', 'pending', progress.documentation.pending],
        ]
        for (const [dimension, bucket, expected] of expectations) {
          const result = await getProjectProgressDrilldown(
            tenantA,
            projectA,
            dimension,
            bucket
          )
          expect(result.error).toBeNull()
          expect(result.data!.count, `${dimension}/${bucket} count`).toBe(
            expected
          )
          expect(result.data!.items.length, `${dimension}/${bucket} list`).toBe(
            expected
          )
          expect(result.data!.hasMore).toBe(false)
        }
      })

      it('keeps canceled Issues out of the Work list unless asked for explicitly', async () => {
        const work = await getProjectProgressDrilldown(
          tenantA,
          projectA,
          'work',
          undefined
        )
        expect(work.data!.items.map((item) => item.id)).not.toContain(
          canceledIssue
        )
        expect(work.data!.count).toBe(5)
        const canceled = await getProjectProgressDrilldown(
          tenantA,
          projectA,
          'work',
          'canceled'
        )
        expect(canceled.data!.items.map((item) => item.id)).toEqual([
          canceledIssue,
        ])
      })

      it('bounds a drilldown with hasMore and rejects unknown buckets', async () => {
        const page = await getProjectProgressDrilldown(
          tenantA,
          projectA,
          'work',
          'completed',
          1
        )
        expect(page.data).toMatchObject({ count: 2, hasMore: true })
        expect(page.data!.items).toHaveLength(1)
        const bad = await getProjectProgressDrilldown(
          tenantA,
          projectA,
          'runs',
          'completedish'
        )
        expect(bad.error?.code).toBe('projects/invalid-request')
      })

      it('computes the Work graph from created, completed and canceled times', async () => {
        const history = await getProjectProgressHistory(tenantA, projectA, 7)
        expect(history.data!.points).toHaveLength(7)
        const last = history.data!.points.at(-1)!
        // 2 completed and 1 canceled Issue were created before the window;
        // scope excludes the canceled one, and Issues created in the window count.
        expect(last).toMatchObject({ scope: 5, completed: 2 })
        const completed = history.data!.points.map((point) => point.completed)
        // Completions land 5 and 2 days ago; the window starts 6 days ago.
        expect(completed).toEqual([0, 1, 1, 1, 2, 2, 2])
        expect(history.data!.basis).toBe('work-progress')
      })

      it('removes archived and moved Issues and stops crediting reopened work in progress history', async () => {
        const source = await newProject(tenantA, 'PFSOURCE')
        const destination = await newProject(tenantA, 'PFDEST')
        const reopened = await newIssue({
          tenantId: tenantA, projectId: source, state: 'done',
          createdAt: now - 4 * DAY, completedAt: now - DAY,
        })
        const archived = await newIssue({
          tenantId: tenantA, projectId: source, state: 'done',
          createdAt: now - 2 * DAY, completedAt: now - DAY,
        })
        const moved = await newIssue({
          tenantId: tenantA, projectId: source, state: 'todo', createdAt: now - 2 * DAY,
        })
        const before = await getProjectProgressHistory(tenantA, source, 7)
        expect(before.data?.points.at(-1)).toMatchObject({ scope: 3, completed: 2 })
        await prisma.issue.update({ where: { id: reopened }, data: { completedAt: null, status: 'todo', workflowStateId: state[`${tenantA}:todo`] } })
        await prisma.issue.update({ where: { id: archived }, data: { archivedAt: BigInt(now) } })
        await prisma.issue.update({ where: { id: moved }, data: { projectId: destination } })
        const after = await getProjectProgressHistory(tenantA, source, 7)
        expect(after.data?.generatedAt).toEqual(expect.any(Number))
        expect(after.data?.points.at(-1)).toMatchObject({ scope: 1, completed: 0 })
      })

      it('computes many Projects in a bounded number of queries', async () => {
        const extra = await Promise.all(
          Array.from({ length: 12 }, (_, i) => newProject(tenantA, `PFM${i}`))
        )
        queries.count = 0
        const one = await getProjectProgressMany(tenantA, [projectA])
        const oneCount = queries.count
        queries.count = 0
        const many = await getProjectProgressMany(tenantA, [projectA, ...extra])
        expect(many.size).toBe(13)
        expect(many.get(projectA)!.work).toEqual(one.get(projectA)!.work)
        expect(queries.count).toBe(oneCount)
      })

      it('never reads another tenant: foreign Projects are absent or not found', async () => {
        expect(await getProjectProgress(tenantB, projectA)).toBeNull()
        expect(
          (await getProjectProgressMany(tenantB, [projectA, projectB])).has(
            projectA
          )
        ).toBe(false)
        const drilldown = await getProjectProgressDrilldown(
          tenantB,
          projectA,
          'work',
          undefined
        )
        expect(drilldown.error?.code).toBe('projects/project-not-found')
        const history = await getProjectProgressHistory(tenantB, projectA)
        expect(history.error?.code).toBe('projects/project-not-found')
        const overview = await getProjectOverview(orgB, projectA)
        expect(overview.error?.code).toBe('projects/project-not-found')
      })
    })

    describe('overview', () => {
      it('uses a fixed query count regardless of data volume', async () => {
        const project = await newProject(tenantA, 'PFOV')
        const first = await getProjectOverview(orgA, project)
        expect(first.error).toBeNull()
        queries.count = 0
        await getProjectOverview(orgA, project)
        const small = queries.count

        const lots = await Promise.all(
          Array.from({ length: 30 }, (_, i) =>
            prisma.label.create({
              data: {
                id: generateId('label'),
                tenantId: tenantA,
                name: `ov-label-${i}`,
                createdAt: BigInt(now),
                updatedAt: BigInt(now),
              },
            })
          )
        )
        expect(
          (
            await labels.setEntityLabels(
              tenantA,
              'project',
              project,
              lots.map((label) => label.id)
            )
          ).error
        ).toBeNull()
        await prisma.projectMember.createMany({
          data: Array.from({ length: 30 }, (_, i) => ({
            id: generateId('projectMember'),
            tenantId: tenantA,
            projectId: project,
            userId: `usr_ov_${i}`,
            createdAt: BigInt(now + i),
          })),
        })
        for (let i = 0; i < 25; i++)
          await newIssue({
            tenantId: tenantA,
            projectId: project,
            state: i % 2 ? 'started' : 'backlog',
          })

        queries.count = 0
        const big = await getProjectOverview(orgA, project)
        expect(queries.count).toBe(small)
        expect(small).toBeLessThanOrEqual(25)
        expect(big.data!.labels).toHaveLength(20)
        expect(big.data!.members).toHaveLength(20)
        expect(big.data!.totals).toMatchObject({ labels: 30, members: 30 })
        expect(big.data!.progress.work.total).toBe(25)
      })
    })

    describe('revision and events', () => {
      it('rejects a stale expectedRevision with a 409 and writes nothing', async () => {
        const created = await service.create(orgA, { name: 'Revision Probe' })
        const project = created.data!
        expect(project).toMatchObject({
          health: 'no-signal',
          priority: 'none',
          revision: 0,
          startDatePrecision: 'day',
        })
        const first = await service.update(orgA, project.id, {
          name: 'Revision Probe 2',
          expectedRevision: 0,
        })
        expect(first.data!.revision).toBe(1)
        const stale = await service.update(orgA, project.id, {
          name: 'Lost update',
          expectedRevision: 0,
        })
        expect(stale.error).toMatchObject({
          code: 'projects/project-revision-conflict',
          httpStatus: 409,
          details: { expectedRevision: 0, currentRevision: 1 },
        })
        const row = await prisma.project.findUniqueOrThrow({
          where: { id: project.id },
        })
        expect(row.name).toBe('Revision Probe 2')
        expect(row.revision).toBe(1)
      })

      it('emits Project events in the same transaction as the change', async () => {
        const project = (
          await service.create(orgA, { name: 'Event Probe', targetDate: now })
        ).data!
        const actor = { type: 'user' as const, id: 'usr_actor_1' }
        await service.update(
          orgA,
          project.id,
          {
            status: 'active',
            health: 'at-risk',
            targetDate: now + DAY,
            targetDatePrecision: 'month',
          },
          actor
        )
        await service.remove(orgA, project.id, actor)
        await service.update(orgA, project.id, { archived: false }, actor)
        const events = await prisma.activityEvent.findMany({
          where: {
            tenantId: tenantA,
            entityType: 'project',
            entityId: project.id,
          },
          orderBy: { ordinal: 'asc' },
        })
        expect(events.map((event) => event.eventType)).toEqual([
          'project.status_changed',
          'project.health_changed',
          'project.dates_changed',
          'project.dates_changed',
          'project.archived',
          'project.restored',
        ])
        expect(events[0]).toMatchObject({
          actorType: 'user',
          actorId: 'usr_actor_1',
          metadata: { from: 'planned', to: 'active' },
        })
        expect(events[1]!.metadata).toMatchObject({
          from: 'no-signal',
          to: 'at-risk',
        })
      })

      it('does not emit events when nothing changed', async () => {
        const project = (await service.create(orgA, { name: 'Quiet Probe' }))
          .data!
        await service.update(orgA, project.id, { status: 'planned' })
        expect(
          await prisma.activityEvent.count({
            where: { tenantId: tenantA, entityId: project.id },
          })
        ).toBe(0)
      })

      it('keeps lead, collaborator and member mirrors in one transaction', async () => {
        const project = (await service.create(orgA, { name: 'Lead Probe' }))
          .data!
        const first = await service.update(orgA, project.id, {
          leadUserId: 'usr_lead_1',
        })
        expect(first.data).toMatchObject({
          leadUserId: 'usr_lead_1',
          leadMembershipId: 'mem_lead_1',
        })
        await service.update(orgA, project.id, { leadUserId: 'usr_lead_2' })
        const roster = await prisma.projectMember.findMany({
          where: { projectId: project.id },
          orderBy: { membershipId: 'asc' },
        })
        expect(roster.map((m) => [m.userId, m.membershipId, m.role])).toEqual([
          ['usr_lead_1', 'mem_lead_1', 'editor'],
          ['usr_lead_2', 'mem_lead_2', 'lead'],
        ])
        const lead = await prisma.activityEvent.count({
          where: { entityId: project.id, eventType: 'project.lead_changed' },
        })
        expect(lead).toBe(2)
        const unknown = await service.update(orgA, project.id, {
          leadUserId: 'usr_stranger',
        })
        expect(unknown.error?.code).toBe('projects/invalid-project-lead')
        const removeLead = await service.removeMember(
          orgA,
          project.id,
          'usr_lead_2'
        )
        expect(removeLead.error?.code).toBe(
          'projects/project-lead-collaborator-required'
        )
      })

      it('makes the acting creator lead and unified roster member when no leadUserId is given, while respecting explicit leads and explicit null', async () => {
        const byCreator = await service.create(
          orgA,
          { name: 'Creator Owned' },
          { userId: 'usr_lead_1' }
        )
        expect(byCreator.error).toBeNull()
        expect(byCreator.data).toMatchObject({
          leadUserId: 'usr_lead_1',
          leadMembershipId: 'mem_lead_1',
          memberCount: 1,
        })
        const creatorMembers = await prisma.projectMember.findMany({
          where: { projectId: byCreator.data!.id },
        })
        expect(
          creatorMembers.map((m) => [m.userId, m.membershipId, m.role])
        ).toEqual([['usr_lead_1', 'mem_lead_1', 'lead']])

        const explicitOther = await service.create(
          orgA,
          { name: 'Explicit Lead', leadUserId: 'usr_lead_2' },
          { userId: 'usr_lead_1' }
        )
        expect(explicitOther.error).toBeNull()
        expect(explicitOther.data).toMatchObject({
          leadUserId: 'usr_lead_2',
          leadMembershipId: 'mem_lead_2',
          memberCount: 1,
        })

        const explicitNone = await service.create(
          orgA,
          { name: 'Explicitly Unassigned', leadUserId: null },
          { userId: 'usr_lead_1' }
        )
        expect(explicitNone.error).toBeNull()
        expect(explicitNone.data).toMatchObject({
          leadUserId: null,
          leadMembershipId: null,
          memberCount: 0,
        })
      })
    })

    describe('project labels', () => {
      it('sets and lists labels per Project and never links a foreign tenant label', async () => {
        const mine = await prisma.label.create({
          data: {
            id: generateId('label'),
            tenantId: tenantA,
            name: 'pl-mine',
            createdAt: BigInt(now),
            updatedAt: BigInt(now),
          },
        })
        const theirs = await prisma.label.create({
          data: {
            id: generateId('label'),
            tenantId: tenantB,
            name: 'pl-theirs',
            createdAt: BigInt(now),
            updatedAt: BigInt(now),
          },
        })
        const set = await labels.setEntityLabels(tenantA, 'project', projectA, [
          mine.id,
        ])
        expect(set.data!.map((label) => label.id)).toEqual([mine.id])
        const foreign = await labels.setEntityLabels(
          tenantA,
          'project',
          projectA,
          [mine.id, theirs.id]
        )
        expect(foreign.error?.code).toBe('projects/label-not-found')
        expect(
          (await labels.listEntityLabels(tenantA, 'project', projectA)).total
        ).toBe(1)
        expect(
          (await labels.listEntityLabels(tenantB, 'project', projectA)).total
        ).toBe(0)
        await labels.setEntityLabels(tenantA, 'project', projectA, [])
        expect(
          (await labels.listEntityLabels(tenantA, 'project', projectA)).total
        ).toBe(0)
      })
    })

    describe('Team removal invariant', () => {
      const owner: HumanPrincipal = {
        kind: 'human',
        tenantId: '',
        membershipId: 'mem_owner_1',
        activeMembership: true,
        activeAppAssignment: true,
        memberType: 'member',
        permissions: ['projects.edit', 'projects.view'],
      }
      let teamId = ''
      let leadTeamId = ''
      let projectId = ''
      beforeAll(async () => {
        owner.tenantId = tenantA
        const makeTeam = async (key: string) => {
          const id = generateId('team')
          await prisma.team.create({
            data: {
              id,
              tenantId: tenantA,
              name: key,
              key,
              slug: key.toLowerCase(),
              createdAt: BigInt(now),
              updatedAt: BigInt(now),
            },
          })
          const membership = await prisma.teamMembership.create({
            data: {
              id: generateId('teamMembership'),
              tenantId: tenantA,
              teamId: id,
              membershipId: owner.membershipId,
              effectiveRole: 'owner',
              createdAt: BigInt(now),
              updatedAt: BigInt(now),
            },
          })
          await prisma.teamMembershipSource.create({
            data: {
              id: generateId('teamMembershipSource'),
              tenantId: tenantA,
              teamMembershipId: membership.id,
              sourceType: 'direct',
              grantedRole: 'owner',
              createdAt: BigInt(now),
            },
          })
          return id
        }
        teamId = await makeTeam('TRM')
        leadTeamId = await makeTeam('TRL')
        projectId = await newProject(tenantA, 'PFTEAM')
        await teams.attachProjectTeam(owner, projectId, leadTeamId, 'lead')
        await teams.attachProjectTeam(owner, projectId, teamId, 'contributor')
      })

      it('records team_added when a Team is attached', async () => {
        const events = await prisma.activityEvent.findMany({
          where: { entityId: projectId, eventType: 'project.team_added' },
        })
        expect(events.map((event) => event.metadata)).toEqual(
          expect.arrayContaining([
            expect.objectContaining({ to: teamId, role: 'contributor' }),
          ])
        )
      })

      it('answers 409 with counts while non-terminal Issues of the Team remain', async () => {
        await newIssue({
          tenantId: tenantA,
          projectId,
          teamId,
          state: 'backlog',
        })
        await newIssue({
          tenantId: tenantA,
          projectId,
          teamId,
          state: 'started',
        })
        await newIssue({
          tenantId: tenantA,
          projectId,
          teamId,
          state: 'completed',
        })
        await expect(
          teams.removeProjectTeam(owner, projectId, teamId)
        ).rejects.toMatchObject({
          code: 'projects/project-team-has-open-issues',
          details: {
            projectId,
            teamId,
            openIssueCount: 2,
            byCategory: { backlog: 1, started: 1 },
          },
        })
        expect(
          await prisma.projectTeam.count({ where: { projectId, teamId } })
        ).toBe(1)
        expect(
          await prisma.activityEvent.count({
            where: { entityId: projectId, eventType: 'project.team_removed' },
          })
        ).toBe(0)
      })

      it('removes the Team and emits team_removed once only terminal Issues remain', async () => {
        await prisma.issue.updateMany({
          where: { projectId, teamId },
          data: { workflowStateId: state[`${tenantA}:completed`]! },
        })
        await teams.removeProjectTeam(owner, projectId, teamId)
        expect(
          await prisma.projectTeam.count({ where: { projectId, teamId } })
        ).toBe(0)
        expect(
          await prisma.activityEvent.count({
            where: {
              entityId: projectId,
              eventType: 'project.team_removed',
            },
          })
        ).toBe(1)
      })
    })
  }
)
