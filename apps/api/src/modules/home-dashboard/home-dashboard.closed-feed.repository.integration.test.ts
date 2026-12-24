import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

/**
 * Runs the real closed-feed SQL. Point PROJECTS_HOME_FEED_DB_URL at a migrated,
 * disposable loopback database; without it the suite is skipped.
 */
const databaseUrl = vi.hoisted(() => {
  const url = process.env.PROJECTS_HOME_FEED_DB_URL
  if (!url) return null
  if (new URL(url).hostname !== '127.0.0.1')
    throw new Error(
      'Home feed DB tests require a disposable loopback database.'
    )
  process.env.PROJECTS_DATABASE_URL = url
  return url
})

import { prisma } from '../../db/index.js'
import { readClosedFeed } from './home-dashboard.closed-feed.repository.js'
import { readCompletedHighlights } from './home-dashboard.completed-highlights.repository.js'

const now = 2_000_000
const at = (secondsAgo: number) => BigInt(now - secondsAgo)
const run = `hf${Date.now()}`
const id = (name: string) => `${run}_${name}`
const stamp = { createdAt: at(5000), updatedAt: at(5000) }
const tenantId = id('tenant')

const project = (name: string) => ({
  id: id(name),
  tenantId,
  name,
  key: id(name).toUpperCase(),
  slug: id(name),
  ...stamp,
})

function issue(name: string, number: number, projectName: string) {
  return {
    id: id(name),
    tenantId,
    number,
    identifier: `${run}-${number}`,
    title: name,
    workflowStateId: id('done'),
    projectId: id(projectName),
    completedAt: at(100 * number),
    ...stamp,
  }
}

const event = (
  name: string,
  issueName: string,
  type: string,
  secondsAgo: number,
  actorType: string,
  actorId: string
) => ({
  id: id(name),
  tenantId,
  issueId: id(issueName),
  type,
  createdAt: at(secondsAgo),
  actorType,
  actorId,
})

/** Goals and releases, each with a twin in the hidden project. */
async function seedHighlights() {
  const goal = (name: string, projectName: string, data: object) =>
    prisma.goal.create({
      data: {
        id: id(name),
        tenantId,
        projectId: id(projectName),
        key: name,
        name,
        status: 'completed',
        completedAt: at(50),
        ...stamp,
        ...data,
      },
    })
  await goal('shipped-goal', 'open', { teamId: id('team') })
  await goal('secret-goal', 'hidden', { ownerUserId: 'usr_secret' })
  await goal('deleted-goal', 'open', { deletedAt: at(10) })
  await goal('canceled-goal', 'open', { status: 'canceled' })
  await goal('older-goal', 'open', {
    completedAt: at(200_000),
    ownerUserId: 'usr_owner',
  })

  for (const projectName of ['open', 'hidden']) {
    await prisma.softwareEntity.create({
      data: {
        id: id(`${projectName}-entity`),
        tenantId,
        projectId: id(projectName),
        key: `${projectName}-entity`,
        name: projectName,
        kind: 'service',
        ...stamp,
      },
    })
    await prisma.releaseUnit.create({
      data: {
        id: id(`${projectName}-unit`),
        tenantId,
        projectId: id(projectName),
        softwareEntityId: id(`${projectName}-entity`),
        tagPrefix: id(`${projectName}-unit`),
        ...stamp,
      },
    })
  }
  const release = (name: string, projectName: string, data: object = {}) =>
    prisma.release.create({
      data: {
        id: id(name),
        tenantId,
        projectId: id(projectName),
        releaseUnitId: id(`${projectName}-unit`),
        name,
        version: name,
        status: 'released',
        releasedAt: at(60),
        approvedByUserId: 'usr_approver',
        ...stamp,
        ...data,
      },
    })
  await release('live-release', 'open')
  await release('secret-release', 'hidden', { approvedByUserId: 'usr_secret' })
  await release('draft-release', 'open', { status: 'draft' })
  await release('withdrawn-release', 'open', { status: 'withdrawn' })
  await prisma.activityEvent.create({
    data: {
      id: id('release-event'),
      tenantId,
      actorType: 'user',
      actorId: 'usr_releaser',
      entityType: 'project',
      entityId: id('open'),
      eventType: 'release.status_changed',
      metadata: { releaseId: id('live-release'), to: 'released' },
      createdAt: at(60),
    },
  })

  // One issue in the completed goal, and one in the release.
  await prisma.issue.create({
    data: { ...issue('in-goal', 4, 'open'), goalId: id('shipped-goal') },
  })
  await prisma.issue.create({
    data: { ...issue('in-release', 5, 'open'), releaseId: id('live-release') },
  })
  await prisma.issue.create({
    data: {
      ...issue('secret-in-goal', 6, 'hidden'),
      goalId: id('secret-goal'),
    },
  })
}

describe.skipIf(!databaseUrl)('closed feed against Postgres', () => {
  beforeAll(async () => {
    await prisma.tenant.create({
      data: { id: tenantId, organizationId: id('org'), ...stamp },
    })
    await prisma.project.create({
      data: {
        ...project('open'),
        manualIdentity: { projectType: 'service', iconKey: 'server' },
      },
    })
    await prisma.project.create({ data: project('hidden') })
    await prisma.workflowState.create({
      data: {
        id: id('done'),
        tenantId,
        key: 'done',
        name: 'Done',
        category: 'completed',
        color: '#00aa00',
        ...stamp,
      },
    })
    await prisma.team.create({
      data: {
        id: id('team'),
        tenantId,
        name: 'Core',
        key: 'CORE',
        slug: id('team'),
        color: '#112233',
        ...stamp,
      },
    })
    await prisma.goal.create({
      data: {
        id: id('goal'),
        tenantId,
        projectId: id('open'),
        key: 'G-1',
        name: 'Ship it',
        ...stamp,
      },
    })

    // CORE-181 shape: finalize closed it, the agent was assigned elsewhere.
    await prisma.issue.create({
      data: {
        ...issue('finalized', 1, 'open'),
        goalId: id('goal'),
        teamId: id('team'),
      },
    })
    await prisma.issue.create({ data: issue('elsewhere', 2, 'open') })
    await prisma.issue.create({ data: issue('secret', 3, 'hidden') })
    await prisma.run.create({
      data: {
        id: id('run'),
        tenantId,
        issueId: id('elsewhere'),
        projectId: id('open'),
        number: 1,
        title: 'Run',
        targets: [],
        createdByUserId: 'usr_starter',
        ...stamp,
      },
    })
    await prisma.execution.create({
      data: {
        id: id('agex'),
        tenantId,
        runId: id('run'),
        role: 'implementer',
        status: 'completed',
        assignedIssueId: id('elsewhere'),
        modelKey: 'model-1',
        ...stamp,
      },
    })
    await prisma.issueEvent.createMany({
      data: [
        event('e1', 'finalized', 'status-changed', 5500, 'agent', id('agex')),
        // Newer, but not an execution: the fallback must pass over it.
        event(
          'e2',
          'finalized',
          'commented',
          4000,
          'agent',
          'not-an-execution'
        ),
        event('e3', 'finalized', 'closed', 101, 'system', 'run-finalize'),
        event('e4', 'secret', 'closed', 301, 'user', 'usr_secret'),
      ],
    })
    await seedHighlights()
  }, 60_000)

  afterAll(async () => {
    await prisma.$disconnect()
  })

  const read = () =>
    readClosedFeed({
      tenantId,
      now,
      scope: 'everyone',
      readableProjectIds: [id('open')],
      readableTeamIds: [id('team')],
    })

  it('attributes a finalize close to the agent named by the issue events', async () => {
    const { issues } = await read()
    expect(issues.find((row) => row.id === id('finalized'))).toMatchObject({
      modelKey: 'model-1',
      runCreatedByUserId: 'usr_starter',
      personId: null,
      goal: { id: id('goal'), key: 'G-1', name: 'Ship it' },
      team: { id: id('team'), name: 'Core', icon: null, color: '#112233' },
      project: {
        id: id('open'),
        manualIdentity: { projectType: 'service', iconKey: 'server' },
        detectedIdentity: null,
      },
    })
  })

  it('leaves a close without a finalize event unattributed', async () => {
    const { issues } = await read()
    expect(issues.find((row) => row.id === id('elsewhere'))).toMatchObject({
      modelKey: null,
      runCreatedByUserId: null,
      goal: null,
      team: null,
    })
  })

  it('keeps a hidden project out of rows, people and counts', async () => {
    const data = await read()
    expect(data.counts).toEqual({ issues: 4, agents: 1, people: 0 })
    expect(data.issues.map((row) => row.id)).toEqual([
      id('finalized'),
      id('elsewhere'),
      id('in-goal'),
      id('in-release'),
    ])
    expect(JSON.stringify(data)).not.toContain('usr_secret')
    expect(JSON.stringify(data)).not.toContain('secret')
  })

  const highlights = (
    overrides: Partial<Parameters<typeof readCompletedHighlights>[0]> = {},
    modules = { goals: true, releases: true }
  ) =>
    readCompletedHighlights(
      {
        tenantId,
        now,
        windowSeconds: 86400,
        scope: 'everyone',
        readableProjectIds: [id('open')],
        readableTeamIds: [id('team')],
        ...overrides,
      },
      modules
    )
  const names = async (overrides: Parameters<typeof highlights>[0] = {}) => {
    const data = await highlights(overrides)
    return [...data.goals, ...data.releases].map((row) => row.name)
  }

  it('reads completed goals and released releases only', async () => {
    const data = await highlights()

    expect(data.goals).toMatchObject([
      {
        name: 'shipped-goal',
        completedAt: now - 50,
        project: { id: id('open') },
        team: { id: id('team'), name: 'Core' },
        issues: [{ id: id('in-goal'), completedAt: now - 400 }],
      },
    ])
    expect(data.releases).toMatchObject([
      {
        name: 'live-release',
        version: 'live-release',
        completedAt: now - 60,
        personId: 'usr_releaser',
      },
    ])
  })

  it('reaches older goals in the seven-day window', async () => {
    expect(await names({ windowSeconds: 604800 })).toEqual([
      'shipped-goal',
      'older-goal',
      'live-release',
    ])
  })

  it('keeps a hidden project’s goal out of rows and people', async () => {
    const { goals } = await highlights()

    expect(goals).toHaveLength(1)
    expect(JSON.stringify(goals)).not.toContain('secret')
    expect((await highlights({ readableProjectIds: [] })).goals).toEqual([])
  })

  it('keeps a hidden project’s release out of rows and people', async () => {
    const { releases } = await highlights()

    expect(releases).toHaveLength(1)
    expect(JSON.stringify(releases)).not.toContain('secret')
    expect((await highlights({ readableProjectIds: [] })).releases).toEqual([])
  })

  it('shows both projects to an unrestricted viewer', async () => {
    const seen = await names({
      readableProjectIds: undefined,
      readableTeamIds: undefined,
    })

    expect(seen).toEqual(
      expect.arrayContaining(['secret-goal', 'secret-release'])
    )
  })

  it('does not name a team the viewer cannot read', async () => {
    const { goals } = await highlights({ readableTeamIds: [] })

    expect(goals[0]).toMatchObject({ team: null })
  })

  it('reads nothing for a module that is off', async () => {
    expect(await highlights({}, { goals: false, releases: false })).toEqual({
      goals: [],
      releases: [],
    })
  })

  it('narrows goals and releases to the chosen view', async () => {
    expect(await names({ scope: 'mine', userId: 'usr_releaser' })).toEqual([
      'live-release',
    ])
    expect(
      await names({
        scope: 'mine',
        userId: 'usr_owner',
        windowSeconds: 604800,
      })
    ).toEqual(['older-goal'])
    expect(await names({ scope: 'mine', userId: null })).toEqual([])
    expect(await names({ scope: `team:${id('team')}` })).toEqual([
      'shipped-goal',
    ])
    expect(await names({ scope: 'projects', userId: 'usr_nobody' })).toEqual([])
    expect(
      await names({
        scope: 'for-you',
        userId: 'usr_releaser',
        memberTeamIds: [id('team')],
      })
    ).toEqual(['shipped-goal', 'live-release'])
  })

  it('never widens a view past the readable projects', async () => {
    expect(await names({ scope: 'mine', userId: 'usr_secret' })).toEqual([])
  })
})
