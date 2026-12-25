import express from 'express'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { activityFeedSchema } from '@876/projects'
import { projectActivityUnionSchema } from '@876/projects/project-reads'

import { prisma } from '../../../db/index.js'
import { errorHandler } from '../../../http/error-handler.js'
import {
  withRecordNames,
  type NameScope,
} from '../../../platform/activity-names.js'
import { generateId } from '../../../platform/ids.js'
import { listActivityForScope } from '../../collaboration/activity.service.js'
import * as issues from '../../issues/issues.service.js'
import * as tenants from '../../tenants/index.js'
import { listProjectActivityUnion } from '../project-activity.js'

vi.mock('../../module-state/index.js', () => ({
  effectiveModules: async (_org: string, entitled: readonly string[]) => ({
    data: [...entitled],
    error: null,
  }),
}))

const { createProjectReadsRouter } = await import('../project-reads.routes.js')

const ORG = 'org_activity_history'
const NOW = 1_790_000_000

/**
 * Who may read a history entry is decided in SQL, across several tables, so
 * only real rows show whether a comment or a team-only change gets through.
 */
describe.runIf(process.env.PROJECTS_PROJECT_DB_TESTS === '1')(
  'Record history in PostgreSQL',
  () => {
    let tenantId = ''
    let projectId = ''
    let openTeamId = ''
    const issueIds = { open: '', closed: '' }

    beforeAll(async () => {
      await prisma.tenant.deleteMany({ where: { organizationId: ORG } })
      tenantId = (await tenants.ensure(ORG, { onboarding: true })).data!.id
      const workflowStateId = (await prisma.workflowState.findFirst({
        where: { tenantId, category: 'backlog' },
      }))!.id
      projectId = generateId('project')
      await prisma.project.create({
        data: {
          id: projectId,
          tenantId,
          name: 'History',
          key: 'HIS',
          slug: 'his',
          createdAt: BigInt(NOW),
          updatedAt: BigInt(NOW),
        },
      })

      const teams: string[] = []
      for (const key of ['OPEN', 'SHUT']) {
        const id = generateId('team')
        teams.push(id)
        await prisma.team.create({
          data: {
            id,
            tenantId,
            key,
            name: key,
            slug: key.toLowerCase(),
            createdAt: BigInt(NOW),
            updatedAt: BigInt(NOW),
          },
        })
      }
      openTeamId = teams[0]!

      for (const [index, name] of (['open', 'closed'] as const).entries()) {
        const id = generateId('issue')
        issueIds[name] = id
        await prisma.issue.create({
          data: {
            id,
            tenantId,
            projectId,
            teamId: teams[index]!,
            number: index + 1,
            identifier: `HIS-${index + 1}`,
            title: name,
            status: 'backlog',
            workflowStateId,
            createdAt: BigInt(NOW),
            updatedAt: BigInt(NOW),
          },
        })
        const at = BigInt(NOW + 10 * (index + 1))
        await prisma.issueEvent.create({
          data: {
            id: generateId('issueEvent'),
            tenantId,
            issueId: id,
            actorType: 'agent',
            actorId: 'agex_worker',
            actorUserId: 'usr_lead',
            type: 'assigned',
            toValue: 'usr_lead',
            createdAt: at,
          },
        })
        await prisma.activityEvent.create({
          data: {
            id: generateId('activityEvent'),
            tenantId,
            actorType: 'user',
            actorId: 'usr_lead',
            entityType: 'issue',
            entityId: id,
            eventType: 'issue.status_changed',
            metadata: {},
            createdAt: at,
          },
        })
        for (const deletedAt of [null, at])
          await prisma.comment.create({
            data: {
              id: generateId('comment'),
              tenantId,
              issueId: id,
              authorUserId: 'usr_ada',
              body: 'Note',
              deletedAt,
              createdAt: at + 1n,
              updatedAt: at + 1n,
            },
          })
      }
    })

    afterAll(async () => {
      await prisma.tenant.deleteMany({ where: { organizationId: ORG } })
    })

    const subjects = async (
      query: Parameters<typeof listActivityForScope>[2]
    ) =>
      (await listActivityForScope(tenantId, projectId, query)).data!.items.map(
        (item) => `${item.kind}:${item.subjectId}`
      )

    it('keeps comments out of the unfiltered feed the portal reads', async () => {
      expect(await subjects({})).toEqual([
        `issue-event:${issueIds.closed}`,
        `issue-event:${issueIds.open}`,
      ])
    })

    it('hides another team’s entries from the feed and its pages', async () => {
      const query = {
        kind: 'all' as const,
        readableTeamIds: [openTeamId],
        limit: 1,
      }
      const first = (await listActivityForScope(tenantId, projectId, query))
        .data!
      const second = (
        await listActivityForScope(tenantId, projectId, {
          ...query,
          cursor: first.nextCursor!,
        })
      ).data!

      expect(
        [...first.items, ...second.items].map(
          (item) => `${item.kind}:${item.subjectId}`
        )
      ).toEqual([`comment:${issueIds.open}`, `issue-event:${issueIds.open}`])
      expect(second.hasMore).toBe(false)
    })

    it('hides another team’s entries from the Project history', async () => {
      const entities = async (kind: 'all' | 'comments' | 'changes') =>
        (
          await listProjectActivityUnion(tenantId, projectId, {
            kind,
            readableTeamIds: [openTeamId],
          })
        ).data!.items.map((item) => `${item.eventType}:${item.entityId}`)

      expect(await entities('all')).toEqual([
        `comment.added:${issueIds.open}`,
        `issue.status_changed:${issueIds.open}`,
      ])
      expect(await entities('comments')).toEqual([
        `comment.added:${issueIds.open}`,
      ])
      expect(await entities('changes')).toEqual([
        `issue.status_changed:${issueIds.open}`,
      ])
    })

    it('pages an Issue history across events and comments', async () => {
      const seen: string[] = []
      let after: string | undefined
      do {
        const page = (
          await issues.listIssueActivity(ORG, issueIds.open, {
            kind: 'all',
            limit: 1,
            starting_after: after,
          })
        ).data!
        seen.push(...page.items.map((item) => item.type))
        after = page.hasMore ? page.items.at(-1)!.id : undefined
      } while (after)

      expect(seen).toEqual(['comment.added', 'assigned'])

      const agents = (
        await issues.listIssueActivity(ORG, issueIds.open, { kind: 'agents' })
      ).data!.items
      expect(agents.map((item) => item.type)).toEqual(['assigned'])
      expect(agents[0]!.metadata).toEqual({ launchedByUserId: 'usr_lead' })
    })

    it('withholds the name of a record the reader cannot open', async () => {
      const shut = (await prisma.team.findFirst({
        where: { tenantId, key: 'SHUT' },
      }))!.id
      const goalId = generateId('goal')
      await prisma.goal.create({
        data: {
          id: goalId,
          tenantId,
          projectId,
          key: 'HIS-G1',
          name: 'Ship',
          createdAt: BigInt(NOW),
          updatedAt: BigInt(NOW),
        },
      })
      const named = async (from: string, to: string, scope: NameScope) =>
        (
          await withRecordNames(
            tenantId,
            [{ from, to }],
            { from: 'from', to: 'to' },
            async () => scope
          )
        )[0]!
      const limited = { projectIds: [projectId], teamIds: [openTeamId] }
      const none = { projectIds: [], teamIds: [openTeamId] }

      expect(await named(projectId, shut, {})).toMatchObject({
        fromName: 'History',
        toName: 'SHUT',
      })
      expect(await named(projectId, shut, none)).toMatchObject({
        fromName: null,
        toName: null,
      })
      // A Goal always has a project; an Issue may have none.
      expect(await named(goalId, issueIds.closed, limited)).toMatchObject({
        fromName: 'Ship',
        toName: null,
      })
      expect(await named(goalId, issueIds.open, none)).toMatchObject({
        fromName: null,
        toName: null,
      })
    })

    it('serves the workspace and Project routes in the SDK shapes', async () => {
      const app = express()
      app.use(
        '/v1/organizations/:organizationId/projects',
        createProjectReadsRouter()
      )
      app.use(errorHandler)
      const server = app.listen(0)
      await new Promise<void>((resolve) => server.once('listening', resolve))
      const address = server.address()
      if (!address || typeof address === 'string') throw new Error('No port')

      const read = async (path: string) => {
        const response = await fetch(
          `http://127.0.0.1:${address.port}/v1/organizations/${ORG}/projects${path}`,
          { headers: { 'x-876-service-token': 'scoped-test-token' } }
        )
        const body = (await response.json()) as {
          data: unknown
          error: unknown
        }
        expect(body.error).toBeNull()
        return body.data
      }

      const workspace = activityFeedSchema.parse(
        await read('/activity?kind=comments&actor=usr_ada')
      )
      expect(workspace.items.map((item) => item.type)).toEqual([
        'comment.added',
        'comment.added',
      ])
      const history = projectActivityUnionSchema.parse(
        await read(
          `/${projectId}/activity-union?entityType=issue&entityId=${issueIds.open}&kind=changes`
        )
      )
      expect(history.items.map((item) => item.entityId)).toEqual([
        issueIds.open,
      ])
      server.close()
    })
  }
)
