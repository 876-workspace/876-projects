import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'
import express from 'express'
import request from 'supertest'
import { SERVICE_TOKEN_HEADER } from '@876/projects/shared/core/service-auth/claims'
import type { HumanPrincipal } from '@876/projects/teams'

/**
 * The reads of Home and My Work against real Postgres. Point
 * PROJECTS_HOME_FEED_DB_URL at a migrated, disposable loopback database;
 * without it the suite is skipped.
 */
const databaseUrl = vi.hoisted(() => {
  const url = process.env.PROJECTS_HOME_FEED_DB_URL
  if (!url) return null
  if (new URL(url).hostname !== '127.0.0.1')
    throw new Error(
      'Home read DB tests require a disposable loopback database.'
    )
  process.env.PROJECTS_DATABASE_URL = url
  return url
})

import { pool, prisma } from '../../db/index.js'
import { buildRoutes } from '../../http/routes.js'
import { errorHandler } from '../../http/error-handler.js'
import { requestContext } from '../../http/middleware/request-context.js'
import { setServiceAuthenticatorForTests } from '../../http/scoped-auth.js'
import { providers, setProvidersForTest } from '../../providers/index.js'
import {
  createFakeServiceAuthenticator,
  fakePrincipal,
} from '../../test/fake-service-auth.js'
import { listActiveAgentSessions } from '../agent-sessions/agent-session.service.js'
import { readMyWorkIssues } from '../calendar/calendar.my-work.repository.js'
import { blockedIssueIdsSql } from '../issues/index.js'
import { summarizeLinks } from '../issues/issue-links.service.js'
import {
  canEditTeamIssue,
  canReadTeamIssue,
  listReadableTeamIds,
  loadTeamAccess,
} from '../teams/index.js'
import { Prisma } from '../../db/generated/prisma/client.js'

const run = `hr${Date.now()}`
const id = (name: string) => `${run}_${name}`
const now = Math.floor(Date.now() / 1000)
const at = (secondsAgo: number) => BigInt(now - secondsAgo)
const stamp = { createdAt: at(90_000), updatedAt: at(5000) }
const tenantId = id('tenant')
const organizationId = id('org')
const ME = id('me')
const MEMBERSHIP = id('mem')

const principal: HumanPrincipal = {
  kind: 'human',
  tenantId,
  membershipId: MEMBERSHIP,
  activeMembership: true,
  activeAppAssignment: true,
  memberType: 'member',
  permissions: [],
}

const people = (count: number) =>
  Array.from({ length: count }, (_, index) => id(`person${index}`))

async function project(name: string, visibility = 'organization') {
  await prisma.project.create({
    data: {
      id: id(name),
      tenantId,
      name,
      key: id(name).toUpperCase(),
      slug: id(name),
      visibility,
      status: 'active',
      ...stamp,
    },
  })
}

async function team(
  name: string,
  data: Partial<Prisma.TeamUncheckedCreateInput> = {},
  role?: 'owner' | 'member'
) {
  await prisma.team.create({
    data: {
      id: id(name),
      tenantId,
      name,
      key: id(name),
      slug: id(name),
      ...stamp,
      ...data,
    },
  })
  if (!role) return
  await prisma.teamMembership.create({
    data: {
      id: id(`${name}-membership`),
      tenantId,
      teamId: id(name),
      membershipId: MEMBERSHIP,
      ...stamp,
      sources: {
        create: {
          id: id(`${name}-source`),
          sourceType: 'direct',
          grantedRole: role,
          createdAt: stamp.createdAt,
        },
      },
    },
  })
}

let number = 0
async function issue(
  name: string,
  data: Partial<Prisma.IssueUncheckedCreateInput> = {}
) {
  number += 1
  await prisma.issue.create({
    data: {
      id: id(name),
      tenantId,
      number,
      identifier: `${run}-${number}`,
      title: name,
      projectId: id('open'),
      workflowStateId: id('todo'),
      status: 'todo',
      ...stamp,
      ...data,
    },
  })
}

async function closedIssue(name: string, secondsAgo: number, actorId: string) {
  await issue(name, {
    workflowStateId: id('done'),
    status: 'done',
    completedAt: at(secondsAgo),
  })
  await prisma.issueEvent.create({
    data: {
      id: id(`${name}-closed`),
      tenantId,
      issueId: id(name),
      type: 'closed',
      actorType: 'user',
      actorId,
      actorUserId: actorId,
      createdAt: at(secondsAgo),
    },
  })
}

/** A Run of mine on the Issue, with one Execution. */
async function session(
  name: string,
  issueName: string,
  data: Partial<Prisma.ExecutionUncheckedCreateInput> = {},
  runStatus = 'implementing'
) {
  await prisma.run.create({
    data: {
      id: id(`run-${name}`),
      tenantId,
      projectId: id('open'),
      issueId: id(issueName),
      number: (number += 1),
      title: name,
      status: runStatus,
      targets: [],
      createdByUserId: ME,
      ...stamp,
    },
  })
  await prisma.execution.create({
    data: {
      id: id(`ex-${name}`),
      tenantId,
      runId: id(`run-${name}`),
      role: 'implementer',
      status: 'running',
      sessionTitle: name,
      startedAt: at(120),
      lastServerActivityAt: at(20),
      createdAt: at(120),
      updatedAt: at(20),
      ...data,
    },
  })
}

async function seed() {
  await prisma.tenant.create({
    data: { id: tenantId, organizationId, ...stamp },
  })
  for (const [key, category] of [
    ['todo', 'unstarted'],
    ['in-progress', 'started'],
    ['done', 'completed'],
    ['canceled', 'canceled'],
  ] as const)
    await prisma.workflowState.create({
      data: {
        id: id(key),
        tenantId,
        key,
        name: key,
        category,
        color: '#000000',
        ...stamp,
      },
    })
  await project('open')
  await project('secret', 'private')

  await team('mine', {}, 'member')
  await team('open-team')
  await team('private', { accessMode: 'private' })
  await team('owned-parent', { accessMode: 'private' }, 'owner')
  await team('child', {
    accessMode: 'private',
    parentTeamId: id('owned-parent'),
  })
  await team('under-private', { parentTeamId: id('private') })
  await team('fully-private', {
    parentTeamId: id('owned-parent'),
    visibilityUnderPrivateParent: 'fully_private',
  })
  await team('retired', { status: 'retired' }, 'member')
  await prisma.projectTeam.create({
    data: {
      id: id('project-team'),
      tenantId,
      projectId: id('open'),
      teamId: id('open-team'),
      createdAt: stamp.createdAt,
    },
  })

  await issue('mine-urgent', { assigneeUserId: ME, priority: 'urgent' })
  await issue('mine-low', { assigneeUserId: ME, priority: 'low' })
  await issue('mine-secret', { assigneeUserId: ME, projectId: id('secret') })
  await issue('mine-private-team', {
    assigneeUserId: ME,
    teamId: id('private'),
  })
  await issue('team-work', { teamId: id('mine') })
  await issue('due-soon', { assigneeUserId: ME, dueDate: BigInt(now + 3600) })
  await issue('due-later', {
    assigneeUserId: ME,
    dueDate: BigInt(now + 30 * 86_400),
  })
  await closedIssue('closed-by-me', 30, ME)
  await closedIssue('closed-by-other', 30, people(1)[0]!)

  for (const name of [
    'live',
    'stale',
    'handoff',
    'ended',
    'closed-run',
    'pending',
  ])
    await issue(`work-${name}`)
  await session('live', 'work-live')
  await session('stale', 'work-stale', { lastServerActivityAt: at(86_400) })
  await session('handoff', 'work-handoff')
  await session('ended', 'work-ended', { sessionOutcome: 'completed' })
  await session('closed-run', 'work-closed-run', {}, 'completed')
  await session('pending', 'work-pending')
  for (const [name, provider, runtimeStatus] of [
    ['handoff', 'handoff', 'running'],
    ['pending', 'daemon', 'pending'],
  ] as const)
    await prisma.executionRuntimeBinding.create({
      data: {
        executionId: id(`ex-${name}`),
        tenantId,
        provider,
        authority: 'projects',
        runtimeStatus,
        heartbeatAt: at(20),
      },
    })

  await seedDependencies()
}

const RULES = ['completed', 'merged', 'deployed', 'accepted'] as const
const PREDECESSORS = [
  'open',
  'done',
  'canceled',
  'deleted',
  'merged',
  'deployed',
  'failed-deploy',
  'accepted',
] as const

/** Every rule against every kind of predecessor, one successor for each pair. */
async function seedDependencies() {
  for (const kind of PREDECESSORS) {
    const status = kind === 'done' || kind === 'canceled' ? kind : 'todo'
    await issue(`pre-${kind}`, {
      status,
      workflowStateId: id(status),
      ...(kind === 'deleted' ? { deletedAt: at(10) } : {}),
    })
  }
  for (const [kind, linkKind, state] of [
    ['merged', 'pull-request', 'merged'],
    ['deployed', 'deploy', 'succeeded'],
    ['failed-deploy', 'deploy', 'failed'],
  ] as const)
    await prisma.workItemDevelopmentLink.create({
      data: {
        id: id(`link-${kind}`),
        tenantId,
        workItemId: id(`pre-${kind}`),
        kind: linkKind,
        state,
        url: 'https://example.test',
        externalId: id(kind),
        ...stamp,
      },
    })
  await session('accepted', 'pre-accepted', {
    accepted: true,
    status: 'completed',
  })
  for (const rule of RULES)
    for (const kind of PREDECESSORS) {
      await issue(`succ-${rule}-${kind}`, { assigneeUserId: id('blocked') })
      await prisma.issueDependency.create({
        data: {
          id: id(`dep-${rule}-${kind}`),
          tenantId,
          predecessorIssueId: id(`pre-${kind}`),
          successorIssueId: id(`succ-${rule}-${kind}`),
          satisfiedWhen: rule,
          createdAt: stamp.createdAt,
        },
      })
    }
}

const TOKEN = 'home-reads-token'

function app() {
  const server = express()
  server.use(express.json())
  server.use(requestContext)
  server.use(buildRoutes())
  server.use(errorHandler)
  return server
}

/** The statements one request sends, and what it answers. */
async function measure(path: string, membershipId?: string) {
  const query = vi.spyOn(pool, 'query')
  let call = request(app())
    .get(`/v1/organizations/${organizationId}${path}`)
    .set(SERVICE_TOKEN_HEADER, TOKEN)
  if (membershipId) call = call.set('x-actor-membership-id', membershipId)
  const response = await call
  const statements = query.mock.calls.length
  query.mockRestore()
  expect(response.status, response.text).toBe(200)
  return { statements, data: response.body.data }
}

describe.skipIf(!databaseUrl)('Home and My Work reads against Postgres', () => {
  beforeAll(seed, 60_000)

  afterAll(async () => {
    await prisma.$disconnect()
  })

  beforeEach(() => {
    setServiceAuthenticatorForTests(
      createFakeServiceAuthenticator({
        [TOKEN]: fakePrincipal({ scopes: ['projects.platform.manage'] }),
      })
    )
    setProvidersForTest({
      identity: {
        ...providers.identity,
        loadCoreTeamPeople: async () => [
          {
            membershipId: MEMBERSHIP,
            userId: ME,
            organizationRole: 'member',
            status: 'active',
            memberType: 'member',
            projectsAccess: true,
            permissions: [],
          },
        ],
        createHostPlatformClient: () =>
          ({
            users: {
              retrieve: async () => ({
                data: { first_name: 'A', last_name: 'Person', avatar: null },
                error: null,
              }),
            },
          }) as unknown as ReturnType<
            typeof providers.identity.createHostPlatformClient
          >,
      },
    })
  })

  it('reads a Team rule for all Teams as it reads it for one', async () => {
    const all = await loadTeamAccess(principal)
    const teams = await prisma.team.findMany({ where: { tenantId } })

    for (const { id: teamId, name } of teams) {
      expect(all.canRead(teamId), name).toBe(
        await canReadTeamIssue(principal, teamId)
      )
      expect(all.canEdit(teamId), name).toBe(
        await canEditTeamIssue(principal, teamId)
      )
    }
    expect([...all.readable].sort()).toEqual(
      (await listReadableTeamIds(principal)).sort()
    )
    expect([...all.member].sort()).toEqual(
      (await listReadableTeamIds(principal, { membersOnly: true })).sort()
    )
  })

  it('marks blocked Issues as the Issue list does', async () => {
    const successors = RULES.flatMap((rule) =>
      PREDECESSORS.map((kind) => id(`succ-${rule}-${kind}`))
    )
    const summaries = await summarizeLinks(tenantId, successors)
    const rows = await prisma.$queryRaw<{ id: string }[]>(
      blockedIssueIdsSql(tenantId, Prisma.sql`TRUE`)
    )

    expect(rows.map((row) => row.id).sort()).toEqual(
      successors.filter((key) => summaries.get(key)!.blocked).sort()
    )
  })

  it('takes the same sessions for live as the Live View', async () => {
    const live = await listActiveAgentSessions({
      tenantId,
      createdByUserId: ME,
      now,
    })
    const sections = await readMyWorkIssues({
      tenantId,
      userId: ME,
      now,
      startOfToday: now - 3600,
      access: { readableProjectIds: null, allowUnassignedWorkspace: true },
    })

    expect([...sections.activeExecutionIds].sort()).toEqual(
      live.map((execution) => execution.id).sort()
    )
    expect(sections.agentWork.rows.map((row) => row.title)).toEqual([
      'work-live',
    ])
  })

  it('leaves hidden Projects and private Teams out of every section', async () => {
    const { data } = await measure(`/my-work?userId=${ME}`, MEMBERSHIP)
    const titles = (section: { items: { title: string }[] }) =>
      section.items.map((item) => item.title)

    expect(titles(data.assigned)).not.toContain('mine-secret')
    expect(titles(data.assigned)).not.toContain('mine-private-team')
    // Urgent first and low after those without a priority below it.
    expect(titles(data.assigned)[0]).toBe('mine-urgent')
    expect(titles(data.assigned)[1]).toBe('mine-low')
    expect(titles(data.teamIssues)).toEqual(['team-work'])
    expect(titles(data.due)).toEqual(['due-soon'])
    expect(titles(data.completedToday)).toEqual(['closed-by-me'])
    expect(data.sectionErrors).toEqual({})
  })

  it('sends the same statements however much work and however many people', async () => {
    const paths = [
      `/home-dashboard?assigneeUserId=${ME}`,
      `/my-work?userId=${ME}`,
    ]
    const counts = async () => {
      const result: number[] = []
      for (const path of paths) {
        result.push((await measure(path)).statements)
        result.push((await measure(path, MEMBERSHIP)).statements)
      }
      return result
    }
    const before = await counts()

    for (const [index, person] of people(12).entries()) {
      await issue(`more-open-${index}`, { assigneeUserId: ME })
      await closedIssue(`more-closed-${index}`, 100 + index, person)
      await team(`more-team-${index}`, {}, 'member')
      await session(`more-${index}`, `more-open-${index}`)
    }

    expect(await counts()).toEqual(before)
    // Home as a service and as a member, then My Work the same way.
    expect(before).toEqual([5, 11, 7, 13])
  })
})
