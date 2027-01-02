import express from 'express'
import request from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const db = vi.hoisted(() => ({
  outlines: vi.fn(),
  lineage: vi.fn(),
  launches: vi.fn(),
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
  queuedLaunches: db.launches,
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
    sessions: new Map(
      ids.flatMap((id) => (id === 'waiting' ? [] : [[id, session(id)]]))
    ),
  }),
  machineIds: async (_tx: unknown, _tenant: string, ids: string[]) =>
    new Map(ids.map((id) => [id, `mach-${id}`])),
  relatedRows: async () => ({
    projects: [],
    goals: [],
    briefs: [],
    reports: [],
    todos: [],
  }),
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

const seconds = () => BigInt(Math.floor(Date.now() / 1000))

function session(id: string) {
  return {
    id,
    runId: `run-${id}`,
    parentExecutionId: null,
    status: 'running',
    role: '',
    sessionTitle: `Work ${id}`,
    sessionOutcome: null,
    createdAt: seconds(),
    startedAt: seconds(),
    finishedAt: null,
    lastServerActivityAt: seconds(),
    lastMcpActivityAt: null,
    lastRuntimeEventAt: null,
    runTitle: 'Run',
    runStatus: 'implementing',
    runIssueId: 'issue',
    assignedIssueId: null,
    binding: {
      authority: 'observed',
      runtimeStatus: 'running',
      heartbeatAt: seconds(),
      machineId: `mach-${id}`,
    },
    tasks: [],
  }
}

function row(id: string, extra: Record<string, unknown> = {}) {
  return {
    id,
    tenantId: 'tenant',
    runId: `run-${id}`,
    parentExecutionId: null,
    delegationDepth: 0,
    sessionTitle: `Work ${id}`,
    sessionOutcome: null,
    harnessKey: 'claude-code',
    role: '',
    status: 'running',
    startedAt: seconds(),
    createdAt: seconds(),
    lastServerActivityAt: seconds(),
    finishedAt: null,
    assignedTasks: [],
    runtimeBinding: {
      provider: 'local',
      authority: 'observed',
      runtimeStatus: 'running',
      heartbeatAt: seconds(),
    },
    run: {
      id: `run-${id}`,
      steps: [],
      status: 'implementing',
      projectId: 'project',
      issue: { id: 'issue', identifier: 'PRJ-1', goalId: null },
    },
    ...extra,
  }
}

const launch = {
  id: 'waiting',
  parentId: 'theirs',
  runId: 'run-theirs',
  issueId: 'issue',
  briefId: 'brief',
  briefTitle: 'Read the plan',
  machineId: 'mach-queue',
  reasonCode: 'MACHINE_AT_CAPACITY',
  reasonDetail: 'account-secret is full',
  createdAt: 1_800_000_000,
  projectId: 'project',
  executionStatus: null,
}

const roots = (ids: readonly string[]) => ids.map((id) => row(id))

function ownedBy(owners: Record<string, string>) {
  db.facts.mockImplementation(async (_tenant: string, ids: string[]) =>
    ids.map((id) => ({
      id,
      runtimeBinding: { account: `account-${id}`, machine: null },
      issueClaims: owners[id]
        ? [{ ownerUserId: owners[id], ownerName: null, accountLabel: null }]
        : [],
    }))
  )
}

function read(path: string, organizationRole: string | null = 'member') {
  const app = express()
  app.use((_req, res, next) => {
    if (organizationRole)
      res.locals.session = {
        userId: 'usr_me',
        organizationId: 'org',
        permissions: [],
        modules: [],
        membershipId: 'mem_me',
        organizationRole,
        memberType: 'member',
      }
    else res.locals.projectsAuth = { userId: null, role: 'service' }
    next()
  })
  app.use('/v1/organizations/:organizationId', createAgentSessionRouter())
  return request(app).get(`/v1/organizations/org/delivery/live${path}`)
}

type Rows = { id: string }[]
const ids = (result: { body: { data: { data: Rows } } }) =>
  result.body.data.data.map((record) => record.id).sort()

beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(providers.identity, 'createHostWorkspaceClient').mockReturnValue({
    members: { list: async () => ({ data: { data: [] }, error: null }) },
  } as never)
  db.outlines.mockResolvedValue(roots(['mine', 'theirs']))
  db.lineage.mockResolvedValue(roots(['theirs']))
  db.launches.mockResolvedValue([])
  ownedBy({ mine: 'usr_me', theirs: 'usr_other' })
})

describe('GET /delivery/live', () => {
  it('gives a member their own orchestrators, and the team on request', async () => {
    expect(ids(await read('/orchestrators'))).toEqual(['mine'])
    expect(ids(await read('/orchestrators?scope=team'))).toEqual([
      'mine',
      'theirs',
    ])
  })

  it("gives a member the machine and account of their own orchestrator's workers", async () => {
    const tree = [row('mine'), row('worker', { parentExecutionId: 'mine' })]
    db.outlines.mockResolvedValue(tree)
    db.lineage.mockResolvedValue(tree)

    const agents = await read('/orchestrators/mine/agents')

    // No claim names the worker: it is its orchestrator's owner's.
    expect(agents.body.data.data).toMatchObject([
      {
        id: 'worker',
        parent: 'mine',
        user: 'usr_me',
        machine: 'mach-worker',
        account: 'account-worker',
      },
    ])
  })

  it('does not take the creator of a Run as the owner of a session on it', async () => {
    const run = { ...row('theirs').run, createdByUserId: 'usr_me' }
    db.outlines.mockResolvedValue(
      ['unclaimed', 'theirs', 'private'].map((id) => row(id, { run }))
    )
    db.facts.mockImplementation(async (_tenant: string, ids: string[]) =>
      ids.map((id) => ({
        id,
        runtimeBinding: {
          account: `account-${id}`,
          machine:
            id === 'private'
              ? { ownerUserId: 'usr_other', visibility: 'private' }
              : null,
        },
        issueClaims:
          id === 'theirs'
            ? [
                {
                  ownerUserId: 'usr_other',
                  ownerName: null,
                  accountLabel: null,
                },
              ]
            : [],
      }))
    )

    expect(ids(await read('/orchestrators'))).toEqual([])
    const team = await read('/orchestrators?scope=team')
    expect(team.body.data.data).toHaveLength(3)
    expect(JSON.stringify(team.body)).not.toMatch(/account-|mach-/)
  })

  it('names the owner no claim names', async () => {
    vi.spyOn(providers.identity, 'createHostWorkspaceClient').mockReturnValue({
      members: {
        list: async () => ({
          data: {
            data: [
              { user_id: 'usr_other', first_name: 'Ada', last_name: 'Byron' },
            ],
          },
          error: null,
        }),
      },
    } as never)

    const team = await read('/orchestrators?scope=team&expand[]=data.user')

    expect(team.body.data.data).toContainEqual(
      expect.objectContaining({
        id: 'theirs',
        user: { object: 'user', id: 'usr_other', name: 'Ada Byron' },
      })
    )
  })

  it('lists every running orchestrator, however many sessions have ended', async () => {
    const ended = {
      status: 'completed',
      sessionOutcome: 'completed',
      finishedAt: seconds(),
    }
    db.outlines.mockResolvedValue([
      ...Array.from({ length: 250 }, (_, index) => row(`done-${index}`, ended)),
      ...Array.from({ length: 250 }, (_, index) => row(`live-${index}`)),
    ])
    const found = new Set<string>()
    let after = ''

    for (;;) {
      const page = await read(
        `/orchestrators?scope=team&limit=50${after}`,
        null
      )
      const records = page.body.data.data as Rows
      for (const record of records) found.add(record.id)
      if (!page.body.data.has_more) break
      after = `&starting_after=${records.at(-1)!.id}`
    }

    expect(found.size).toBe(250)
  })

  it("leaves another's and an unowned agent's machine, account and queue detail out for a member", async () => {
    db.launches.mockResolvedValue([launch])
    db.outlines.mockResolvedValue(roots(['mine', 'theirs', 'nobody']))

    const team = await read('/orchestrators?scope=team')
    const agents = await read('/orchestrators/theirs/agents')

    for (const id of ['theirs', 'nobody']) {
      const record = (team.body.data.data as { id: string }[]).find(
        (item) => item.id === id
      )
      expect(record).toBeDefined()
      expect(record).not.toHaveProperty('machine')
      expect(record).not.toHaveProperty('account')
    }
    const [queued] = agents.body.data.data as Record<string, unknown>[]
    expect(queued).toMatchObject({ id: 'waiting', state: 'queued' })
    expect(queued).not.toHaveProperty('machine')
    expect(queued!.queue).toEqual({
      reason: 'MACHINE_AT_CAPACITY',
      since: launch.createdAt,
    })
    expect(JSON.stringify([team.body, agents.body])).not.toMatch(
      /account-theirs|account-secret|account-nobody|mach-theirs|mach-queue|mach-nobody/
    )
  })

  it.each([
    ['an organization admin', 'admin'],
    ['a service credential', null],
  ])('shows %s every machine, account and detail', async (_who, role) => {
    db.launches.mockResolvedValue([launch])

    const agents = await read('/orchestrators/theirs/agents', role)
    const team = await read('/orchestrators?scope=team', role)

    expect(agents.body.data.data[0]).toMatchObject({
      machine: 'mach-queue',
      queue: { detail: 'account-secret is full' },
    })
    expect(JSON.stringify(team.body)).toContain('account-theirs')
  })

  it('does not find a machine the viewer may not see', async () => {
    const path = '/orchestrators?scope=team&machine=mach-theirs'

    expect(ids(await read(path))).toEqual([])
    expect(ids(await read(path, 'admin'))).toEqual(['theirs'])
  })

  it.each([
    ['a limit above the maximum', '/orchestrators?limit=51', 'limit'],
    [
      'a path that cannot be expanded',
      '/orchestrators?expand[]=data.run',
      'expand',
    ],
    [
      'a limit above 10 with an expanded list',
      '/orchestrators?expand[]=data.todos&limit=11',
      'limit',
    ],
    ['a parameter it does not know', '/orchestrators?sort=title', 'sort'],
    ['a scope it does not know', '/orchestrators?scope=everyone', 'scope'],
  ])('refuses %s', async (_case, path, param) => {
    const result = await read(path)

    expect(result.status).toBe(400)
    expect(result.body.error).toMatchObject({
      code: 'projects/invalid-request',
      param,
    })
  })

  it('returns 10 records at most when a list is expanded', async () => {
    db.outlines.mockResolvedValue(
      roots(Array.from({ length: 12 }, (_, index) => `root-${index}`))
    )
    ownedBy({})

    const result = await read(
      '/orchestrators?scope=team&expand[]=data.todos',
      null
    )

    expect(result.body.data.data).toHaveLength(10)
    expect(result.body.data.has_more).toBe(true)
  })
})
