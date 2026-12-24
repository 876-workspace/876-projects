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
    expect(data.counts).toEqual({ issues: 2, agents: 1, people: 0 })
    expect(data.issues.map((row) => row.id)).toEqual([
      id('finalized'),
      id('elsewhere'),
    ])
    expect(JSON.stringify(data)).not.toContain('usr_secret')
    expect(JSON.stringify(data)).not.toContain('secret')
  })
})
