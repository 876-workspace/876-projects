import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { prisma } from '../../../db/index.js'
import { generateId } from '../../../platform/ids.js'
import * as saved from '../../coordination/saved-views.service.js'
import * as pins from '../../coordination/resource-pins.service.js'
import {
  createNumberedRun,
  updateRun,
} from '../../delivery/delivery.repository.js'
import { createPlan } from '../../plans/plans.repository.js'
import * as software from '../../software/software.service.js'
import * as tenants from '../../tenants/index.js'
import { listProjectActivityUnion } from '../project-activity.js'
import { getProjectDocsReadiness } from '../project-docs.service.js'
import { listPortfolioProjects } from '../project-portfolio.service.js'
import {
  getProjectProgress,
  getProjectProgressDrilldown,
} from '../project-progress.service.js'
import { getProjectRunsRollup } from '../project-runs.service.js'
import { getProjectVerificationRollup } from '../project-verification.service.js'

const org = 'org_p4_fixes_a'
const otherOrg = 'org_p4_fixes_b'
const now = Math.floor(Date.now() / 1000)
let tenantId = ''
let otherTenantId = ''
let projectId = ''
let state = ''
let seq = 0

async function newProject(tenant: string, key: string, position = 0) {
  const id = generateId('project')
  await prisma.project.create({
    data: {
      id,
      tenantId: tenant,
      name: key,
      key,
      slug: key.toLowerCase(),
      position,
      createdAt: BigInt(now - position),
      updatedAt: BigInt(now),
    },
  })
  return id
}

async function newIssue(project: string, deleted = false) {
  seq += 1
  const id = generateId('issue')
  await prisma.issue.create({
    data: {
      id,
      tenantId,
      projectId: project,
      number: seq,
      identifier: `FX-${seq}`,
      title: `Issue ${seq}`,
      status: 'backlog',
      workflowStateId: state,
      createdAt: BigInt(now),
      updatedAt: BigInt(now - seq),
      deletedAt: deleted ? BigInt(now) : null,
    },
  })
  return id
}

async function newRun(
  project: string,
  issueId: string,
  status: string,
  number: number
) {
  const id = generateId('run')
  await prisma.run.create({
    data: {
      id,
      tenantId,
      projectId: project,
      issueId,
      number,
      title: `Run ${number}`,
      status,
      targets: [],
      createdAt: BigInt(now),
      updatedAt: BigInt(now),
    },
  })
  return id
}

describe.runIf(process.env.PROJECTS_PROJECT_DB_TESTS === '1')(
  'P4 review fixes in PostgreSQL',
  () => {
    beforeAll(async () => {
      for (const o of [org, otherOrg])
        await prisma.tenant.deleteMany({ where: { organizationId: o } })
      tenantId = (await tenants.ensure(org, { onboarding: true })).data!.id
      otherTenantId = (await tenants.ensure(otherOrg, { onboarding: true }))
        .data!.id
      state = (await prisma.workflowState.findFirst({
        where: { tenantId, category: 'backlog' },
      }))!.id
      projectId = await newProject(tenantId, 'FXA')
    })
    afterAll(async () => {
      for (const id of [tenantId, otherTenantId])
        if (id) {
          await prisma.teamAuditEvent.deleteMany({ where: { tenantId: id } })
          await prisma.tenant.delete({ where: { id } })
        }
    })

    describe('activity union', () => {
      it('records Plan and Run events with their mutations and does not lose old entities', async () => {
        const project = await newProject(tenantId, 'FXACT')
        // 510 Issues: more than the old 500-id cap. The oldest one is the one
        // that has an event.
        const issueIds: string[] = []
        for (let i = 0; i < 510; i += 1) issueIds.push(await newIssue(project))
        const oldest = issueIds[issueIds.length - 1]!
        await prisma.activityEvent.create({
          data: {
            id: generateId('activityEvent'),
            tenantId,
            actorType: 'user',
            actorId: 'usr_1',
            entityType: 'issue',
            entityId: oldest,
            eventType: 'issue.status_changed',
            metadata: { from: 'a', to: 'b' },
            createdAt: BigInt(now - 1000),
          },
        })
        const plan = await createPlan(
          tenantId,
          project,
          {
            title: 'Fix plan',
            body: 'text',
            kind: 'exploration',
            status: 'draft',
            associations: [],
            contentFormat: 'markdown',
            contentJson: null,
            contentSchemaVersion: null,
            authorUserId: 'usr_1',
          } as never,
          BigInt(now)
        )
        expect(plan.error).toBeNull()
        const run = await createNumberedRun({
          id: generateId('run'),
          tenantId,
          issueId: issueIds[0]!,
          projectId: project,
          title: 'Run',
          status: 'planning',
          strategy: 'single',
          baseBranch: null,
          workingBranch: null,
          targets: [],
          sourceRef: null,
          createdByUserId: 'usr_1',
          planId: null,
          planRevisionId: null,
          harnessSessionId: null,
          executionPattern: null,
          baseRevision: null,
          result: null,
          completionSummary: null,
          createdAt: BigInt(now),
          updatedAt: BigInt(now),
        } as never)
        const moved = await updateRun(tenantId, run.id, 'planning', {
          status: 'implementing',
          updatedAt: BigInt(now + 1),
        } as never)
        expect(moved?.status).toBe('implementing')

        const feed = await listProjectActivityUnion(tenantId, project, {
          limit: 100,
        })
        const types = feed.data!.items.map((i) => i.eventType)
        expect(types).toContain('issue.status_changed')
        expect(types).toContain('plan.created')
        expect(types).toContain('run.created')
        expect(types).toContain('run.status_changed')
        // Tenant isolation: another tenant sees nothing for this Project.
        const foreign = await listProjectActivityUnion(otherTenantId, project)
        expect(foreign.error?.code).toBe('projects/project-not-found')
      })
    })

    describe('saved views', () => {
      it('appends new views and renumbers neighbours on reorder', async () => {
        const viewer = { userId: 'usr_sv', permissions: ['projects.edit'] }
        const ids: string[] = []
        for (const name of ['one', 'two', 'three']) {
          const created = await saved.createView(
            org,
            {
              subjectType: 'issue',
              scopeType: 'project',
              scopeId: projectId,
              name,
              visibility: 'shared',
              filters: {
                v: 1,
                root: { kind: 'group', op: 'and', children: [] },
              },
              display: {},
            } as never,
            viewer
          )
          expect(created.error).toBeNull()
          ids.push(created.data!.id)
        }
        const positions = async () =>
          (
            await saved.listViews(
              org,
              {
                subjectType: 'issue',
                scopeType: 'project',
                scopeId: projectId,
              } as never,
              viewer
            )
          ).data!.map((v) => [v.name, v.position])
        expect(await positions()).toEqual([
          ['one', 0],
          ['two', 1],
          ['three', 2],
        ])
        await saved.updateView(org, ids[2]!, { position: 0 }, viewer)
        expect(await positions()).toEqual([
          ['three', 0],
          ['one', 1],
          ['two', 2],
        ])
      })
    })

    describe('verification counts', () => {
      it('counts the full scope, caps only rows, and matches progress.drilldown', async () => {
        const project = await newProject(tenantId, 'FXVER')
        const issue = await newIssue(project)
        const deletedIssue = await newIssue(project, true)
        await prisma.issueAcceptanceCriterion.createMany({
          data: Array.from({ length: 260 }, (_, i) => ({
            id: generateId('acceptanceCriterion'),
            tenantId,
            issueId: issue,
            description: `c${i}`,
            status: i < 255 ? 'pending' : 'passed',
            createdAt: BigInt(now),
            updatedAt: BigInt(now - i),
          })),
        })
        const run = await newRun(project, issue, 'implementing', 1)
        const deletedRun = await newRun(
          project,
          deletedIssue,
          'implementing',
          1
        )
        for (const runId of [run, deletedRun])
          await prisma.verification.create({
            data: {
              id: generateId('verification'),
              tenantId,
              runId,
              name: 'check',
              kind: 'test',
              status: 'failed',
              createdAt: BigInt(now),
              updatedAt: BigInt(now),
            },
          })
        const rollup = (await getProjectVerificationRollup(tenantId, project))
          .data!
        expect(rollup.rows.length).toBeLessThan(
          rollup.counts.pending + rollup.counts.verified + rollup.counts.failed
        )
        expect(rollup.truncated).toBe(true)
        expect(rollup.counts.pending).toBe(255)
        // The deleted Issue's check is out of scope everywhere.
        expect(rollup.counts.failed).toBe(1)
        for (const [bucket, count] of [
          ['pending', rollup.counts.pending],
          ['failed', rollup.counts.failed],
          ['verified', rollup.counts.verified],
        ] as const) {
          const drill = await getProjectProgressDrilldown(
            tenantId,
            project,
            'verification',
            bucket
          )
          expect(drill.data!.count).toBe(count)
        }
        const criterionRow = rollup.rows.find((r) => r.kind === 'criterion')!
        expect(criterionRow.runTrace).toBe('approximate')
        expect(rollup.rows.find((r) => r.kind === 'check')!.runTrace).toBe(
          'exact'
        )
      })
    })

    describe('docs readiness counts', () => {
      it('does not derive counts from capped rows', async () => {
        const project = await newProject(tenantId, 'FXDOC')
        const pages = Array.from({ length: 260 }, (_, i) => ({
          id: generateId('docsPage'),
          revisionId: generateId('docsRevision'),
          index: i,
        }))
        await prisma.docsPage.createMany({
          data: pages.map(({ id, revisionId, index: i }) => ({
            id,
            tenantId,
            projectId: project,
            key: `p${i}`,
            title: `Page ${i}`,
            mode: 'reference',
            audience: 'developer',
            publishedRevisionId: revisionId,
            unitKind: 'module',
            unitKey: `p${i}`,
            unitStatus: i < 10 ? 'verified' : 'stale',
            createdAt: BigInt(now),
            updatedAt: BigInt(now - i),
          })),
        })
        await prisma.docsRevision.createMany({
          data: pages.map(({ id: pageId, revisionId, index: i }) => ({
            id: revisionId,
            tenantId,
            projectId: project,
            pageId,
            state: 'published',
            draftedByKind: 'user',
            createdAt: BigInt(now - i),
            publishedAt: BigInt(now - i),
          })),
        })
        const docs = (await getProjectDocsReadiness(tenantId, project)).data!
        const progress = (await getProjectProgress(tenantId, project))!
        expect(
          await prisma.docsRevision.count({
            where: { tenantId, projectId: project, state: 'published' },
          })
        ).toBe(260)
        expect(docs.rows.length).toBe(250)
        expect(docs.truncated).toBe(true)
        expect(docs.counts.current).toBe(10)
        expect(docs.counts.pendingTotal).toBe(250)
        expect(docs.counts.current).toBe(progress.documentation.current)
        expect(docs.counts.pendingTotal).toBe(progress.documentation.pending)
      })
    })

    describe('runs roll-up', () => {
      it('attributes development links to their Run, bounds results and skips deleted Issues', async () => {
        const project = await newProject(tenantId, 'FXRUN')
        const issue = await newIssue(project)
        const deleted = await newIssue(project, true)
        const runA = await newRun(project, issue, 'implementing', 1)
        const runB = await newRun(project, issue, 'implementing', 2)
        await newRun(project, deleted, 'implementing', 1)
        const repositoryId = generateId('repository')
        await prisma.repository.create({
          data: {
            id: repositoryId,
            tenantId,
            name: 'repo',
            createdAt: BigInt(now),
            updatedAt: BigInt(now),
          },
        })
        const pullRequest = async (number: number) => {
          const id = generateId('codePullRequest')
          await prisma.codePullRequest.create({
            data: {
              id,
              tenantId,
              repositoryId,
              number,
              url: `https://example.test/pr/${number}`,
              lastEventAt: BigInt(now),
              createdAt: BigInt(now),
              updatedAt: BigInt(now),
            },
          })
          return id
        }
        const link = async (number: number, runId: string | null) =>
          prisma.workItemDevelopmentLink.create({
            data: {
              id: generateId('developmentLink'),
              tenantId,
              workItemId: issue,
              kind: 'pull-request',
              url: `https://example.test/pr/${number}`,
              externalId: `pr-${number}`,
              runId,
              codePullRequestId: await pullRequest(number),
              createdAt: BigInt(now),
              updatedAt: BigInt(now),
            },
          })
        await link(1, runA) // belongs to Run A only
        await link(2, null) // Issue-level: newest Run only
        const rollup = (await getProjectRunsRollup(tenantId, project)).data!
        const all = [
          ...rollup.active,
          ...rollup.needsAttention,
          ...rollup.completed,
        ]
        expect(all.map((r) => r.id).sort()).toEqual([runA, runB].sort())
        expect(rollup.truncated).toBe(false)
        const byId = new Map(all.map((r) => [r.id, r]))
        expect(byId.get(runA)!.pullRequests.map((p) => p.number)).toEqual([1])
        expect(byId.get(runB)!.pullRequests.map((p) => p.number)).toEqual([2])
      })

      it('flags truncation when more Runs exist than are read', async () => {
        const project = await newProject(tenantId, 'FXTRN')
        const issue = await newIssue(project)
        await prisma.run.createMany({
          data: Array.from({ length: 201 }, (_, i) => ({
            id: generateId('run'),
            tenantId,
            projectId: project,
            issueId: issue,
            number: i + 1,
            title: `R${i + 1}`,
            status: 'implementing',
            targets: [],
            createdAt: BigInt(now),
            updatedAt: BigInt(now - i),
          })),
        })
        const rollup = (await getProjectRunsRollup(tenantId, project)).data!
        expect(rollup.truncated).toBe(true)
        expect(rollup.active).toHaveLength(200)
      })
    })

    describe('portfolio', () => {
      it('finds a matching Project beyond the first 250 candidates and hides private Teams', async () => {
        const base = 5000
        // 260 inactive Projects ahead of one with an active Run.
        await prisma.project.createMany({
          data: Array.from({ length: 260 }, (_, i) => ({
            id: generateId('project'),
            tenantId,
            name: `PF${i}`,
            key: `PF${i}`,
            slug: `pf${i}`,
            position: base + i,
            createdAt: BigInt(now),
            updatedAt: BigInt(now),
          })),
        })
        const target = await newProject(tenantId, 'PFTARGET', base + 300)
        const issue = await newIssue(target)
        await newRun(target, issue, 'implementing', 1)
        const result = await listPortfolioProjects(org, {
          activeRun: true,
          q: 'PF',
        })
        expect(result.error).toBeNull()
        expect(result.data!.items.map((i) => i.project.key)).toEqual([
          'PFTARGET',
        ])
        expect(result.data!.truncated).toBe(false)
        expect(result.data!.nextCursor).toBeNull()

        // Without a roll-up filter the page is full and says so.
        const unfiltered = await listPortfolioProjects(org, { q: 'PF' })
        expect(unfiltered.data!.items).toHaveLength(250)
        expect(unfiltered.data!.truncated).toBe(true)
        const next = await listPortfolioProjects(
          org,
          { q: 'PF' },
          { cursor: unfiltered.data!.nextCursor! }
        )
        expect(next.data!.items.length).toBeGreaterThan(0)
        expect(next.data!.truncated).toBe(false)

        const privateTeam = generateId('team')
        await prisma.team.create({
          data: {
            id: privateTeam,
            tenantId,
            name: 'Secret',
            key: 'SEC',
            slug: 'sec',
            accessMode: 'private',
            createdAt: BigInt(now),
            updatedAt: BigInt(now),
          },
        })
        await prisma.projectTeam.create({
          data: {
            id: generateId('projectTeam'),
            tenantId,
            projectId: target,
            teamId: privateTeam,
            createdAt: BigInt(now),
          },
        })
        const filtered = await listPortfolioProjects(org, {
          teamId: [privateTeam],
        })
        expect(filtered.data!.items).toEqual([])
      })
    })

    describe('software context', () => {
      it('returns link titles and verification state, docs, and accepts software-entity pins', async () => {
        const project = await newProject(tenantId, 'FXSW')
        const issue = await newIssue(project)
        const entityId = generateId('softwareEntity')
        await prisma.softwareEntity.create({
          data: {
            id: entityId,
            tenantId,
            projectId: project,
            key: 'auth',
            name: 'Auth',
            kind: 'service',
            createdAt: BigInt(now),
            updatedAt: BigInt(now),
          },
        })
        const page = generateId('docsPage')
        await prisma.docsPage.create({
          data: {
            id: page,
            tenantId,
            projectId: project,
            key: 'auth/overview',
            title: 'Auth overview',
            mode: 'reference',
            audience: 'developer',
            entityId,
            createdAt: BigInt(now),
            updatedAt: BigInt(now),
          },
        })
        await prisma.softwareEntityLink.createMany({
          data: [
            ['confirmed', 'usr_1', null],
            ['inferred', null, 'agex_1'],
          ]
            .map(([name, user, exec], i) => ({
              id: generateId('softwareEntityLink'),
              tenantId,
              entityId,
              subjectType: i === 0 ? 'issue' : 'run',
              subjectId: i === 0 ? issue : 'run_other',
              relation: 'touched',
              createdByUserId: user,
              createdByExecutionId: exec,
              createdAt: BigInt(now - i),
              _name: name,
            }))
            .map(({ _name, ...rest }) => rest),
        })
        const detail = (await software.detail(org, project, entityId)).data!
        const issueLink = detail.links.find((l) => l.subjectType === 'issue')!
        expect(issueLink.verificationState).toBe('confirmed')
        expect(issueLink.title).toMatch(/^FX-\d+ Issue/)
        const runLink = detail.links.find((l) => l.subjectType === 'run')!
        expect(runLink.verificationState).toBe('inferred')
        expect(runLink.title).toBeNull()
        expect(detail.docs.map((d) => d.key)).toEqual(['auth/overview'])

        const pinned = await pins.createResource(
          org,
          project,
          {
            kind: 'internal',
            targetType: 'software-entity',
            targetId: entityId,
          } as never,
          'usr_1'
        )
        expect(pinned.error).toBeNull()
        expect(pinned.data!.target).toEqual({
          type: 'software-entity',
          id: entityId,
        })

        // A create-only upsert of an existing key conflicts instead of overwriting.
        const again = await software.upsert(org, project, {
          key: 'auth',
          name: 'Overwritten',
          kind: 'service',
        } as never)
        expect(again.error?.code).toBe('projects/software-entity-conflict')
      })
    })
  }
)
