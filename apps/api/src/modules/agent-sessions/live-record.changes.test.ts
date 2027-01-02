import express from 'express'
import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const db = vi.hoisted(() => ({
  outlines: vi.fn(),
  lineage: vi.fn(),
  changed: vi.fn(),
  facts: vi.fn(),
}))
vi.mock('../delivery/index.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../delivery/index.js')>()),
  resolveEnabledTenant: async () => ({
    data: { id: 'tenant' },
    error: null,
  }),
}))
vi.mock('../tenants/tenants.repository.js', async (importOriginal) => ({
  ...(await importOriginal<
    typeof import('../tenants/tenants.repository.js')
  >()),
  retrieveByOrganization: async () => ({
    id: 'tenant',
    organizationId: 'org',
  }),
}))
vi.mock('./agent-session.repository.js', () => ({
  transaction: (work: (tx: unknown) => unknown) => work({}),
  listOwnershipFacts: db.facts,
}))
// The statements themselves run against Postgres in live-records.integration.test.ts.
vi.mock('./agent-session.tree-repository.js', () => {
  const outline = async (rows: () => Promise<unknown[]>) =>
    (await rows()).map((row) => ({ row, lastMcpActivityAt: null }))
  return {
    listOutlines: () => outline(db.outlines),
    lineageOutlines: async () => ({
      outlines: await outline(db.lineage),
      attempts: [],
    }),
  }
})
vi.mock('./live-record.repository.js', () => ({
  queuedLaunches: async () => [],
  agentSummaries: async (_tx: unknown, _tenant: string, ids: string[]) =>
    new Map(
      ids.map((id) => [
        id,
        {
          counts: { queued: 0, running: 0, finished: 0, failed: 0, total: 0 },
          preview: [],
        },
      ])
    ),
  recordRows: async (_tx: unknown, _tenant: string, ids: string[]) => ({
    issues: new Map(),
    cardIssues: new Map(),
    sessions: new Map(ids.map((id) => [id, session(id)])),
  }),
  machineIds: async () => new Map(),
  changedIds: db.changed,
  endedLaunches: async () => [],
}))
vi.mock('../../http/internal-auth.js', () => ({
  requireInternalKey: (_req: unknown, _res: unknown, next: () => void) =>
    next(),
}))
vi.mock('../../http/module-access.js', () => ({
  requireModules: () => (_req: unknown, _res: unknown, next: () => void) =>
    next(),
}))
vi.mock('../software/project-access.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../software/project-access.js')>()),
  attachOrganizationProjectScope:
    () => (_req: unknown, _res: unknown, next: () => void) =>
      next(),
}))

import { providers } from '../../providers/index.js'
import { createAgentSessionRouter } from './agent-session.routes.js'
import { liveCursor } from './live-record.mapper.js'

const NOW = 1_800_000_000
const MINUTE = 60

/** The stored times of the sessions of a test, by id. */
const lastActivity = new Map<string, number>()
const activityOf = (id: string) => BigInt(lastActivity.get(id) ?? NOW - 10)

function session(id: string) {
  return {
    id,
    runId: `run-${id}`,
    parentExecutionId: null,
    status: 'running',
    role: '',
    sessionTitle: `Work ${id}`,
    sessionOutcome: null,
    createdAt: BigInt(NOW - 60 * MINUTE),
    startedAt: BigInt(NOW - 60 * MINUTE),
    finishedAt: null,
    lastServerActivityAt: activityOf(id),
    lastMcpActivityAt: null,
    lastRuntimeEventAt: null,
    runTitle: 'Run',
    runStatus: 'implementing',
    runIssueId: 'issue',
    assignedIssueId: null,
    binding: null,
    tasks: [],
  }
}

function row(id: string, parentExecutionId: string | null = null) {
  return {
    ...session(id),
    tenantId: 'tenant',
    parentExecutionId,
    delegationDepth: parentExecutionId ? 1 : 0,
    harnessKey: 'claude-code',
    assignedTasks: [],
    runtimeBinding: null,
    run: {
      id: `run-${id}`,
      steps: [],
      status: 'implementing',
      projectId: 'project',
      issue: { id: 'issue', identifier: 'PRJ-1', goalId: null },
    },
  }
}

function changes(query: string) {
  const app = express()
  app.use((_req, res, next) => {
    res.locals.session = {
      userId: 'usr_me',
      organizationId: 'org',
      permissions: [],
      modules: [],
      membershipId: 'mem_me',
      organizationRole: 'member',
      memberType: 'member',
    }
    next()
  })
  app.use('/v1/organizations/:organizationId', createAgentSessionRouter())
  return request(app).get(
    `/v1/organizations/org/delivery/live/changes?${query}`
  )
}

const since = (secondsAgo: number) => `since=${liveCursor(NOW - secondsAgo)}`

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW * 1000)
  lastActivity.clear()
  vi.spyOn(providers.identity, 'createHostWorkspaceClient').mockReturnValue({
    members: { list: async () => ({ data: { data: [] }, error: null }) },
  } as never)
  db.outlines.mockImplementation(async () => [row('mine'), row('theirs')])
  db.lineage.mockImplementation(async () => [row('mine')])
  db.changed.mockResolvedValue(new Set())
  db.facts.mockImplementation(async (_tenant: string, ids: string[]) =>
    ids.map((id) => ({
      id,
      runtimeBinding: null,
      issueClaims: [
        {
          ownerUserId: id === 'theirs' ? 'usr_other' : 'usr_me',
          ownerName: null,
          accountLabel: null,
        },
      ],
    }))
  )
})

afterEach(() => {
  vi.useRealTimers()
})

describe('GET /delivery/live/changes', () => {
  it('answers an empty list and a new cursor when nothing changed', async () => {
    const result = await changes(since(MINUTE))

    expect(result.body.data).toEqual({
      object: 'list',
      url: '/v1/organizations/org/delivery/live/changes',
      has_more: false,
      cursor: liveCursor(NOW),
      data: [],
    })
  })

  it('returns an agent that time alone made stalled', async () => {
    // 14 minutes before the cursor, 16 minutes before now.
    lastActivity.set('mine', NOW - 16 * MINUTE)

    const result = await changes(since(2 * MINUTE))

    expect(result.body.data.data).toMatchObject([
      { id: 'mine', health: 'stalled' },
    ])
  })

  it("says nothing of a teammate's orchestrator to scope=mine", async () => {
    db.changed.mockResolvedValue(new Set(['theirs']))

    const mine = await changes(since(MINUTE))
    const team = await changes(`${since(MINUTE)}&scope=team`)

    expect(mine.body.data.data).toEqual([])
    expect(team.body.data.data).toMatchObject([{ id: 'theirs' }])
  })

  it('gives no cursor when more changed than the limit allows', async () => {
    const agents = Array.from({ length: 101 }, (_, index) => `agent-${index}`)
    db.lineage.mockImplementation(async () => [
      row('mine'),
      ...agents.map((id) => row(id, 'mine')),
    ])
    db.changed.mockResolvedValue(new Set(agents))

    const result = await changes(`${since(MINUTE)}&orchestrator=mine&limit=100`)

    expect(result.body.data).toMatchObject({ has_more: true, cursor: null })
    expect(result.body.data.data).toHaveLength(100)
    expect(result.body.data.data[0]).toMatchObject({
      object: 'live.orchestrator',
      id: 'mine',
    })
  })

  it.each([
    ['a cursor of 61 minutes', since(61 * MINUTE), 410, 'live/cursor-expired'],
    ['a broken cursor', 'since=lc_!', 400, 'projects/invalid-request'],
    ['a future cursor', since(-6), 400, 'projects/invalid-request'],
    [
      'a filter beside an orchestrator',
      `${since(MINUTE)}&orchestrator=mine&scope=team`,
      400,
      'projects/invalid-request',
    ],
    [
      'an expanded record',
      `${since(MINUTE)}&expand[]=data.user`,
      400,
      'projects/invalid-request',
    ],
  ])('refuses %s', async (_case, query, status, code) => {
    const result = await changes(query)

    expect(result.status).toBe(status)
    expect(result.body.error.code).toBe(code)
  })
})
