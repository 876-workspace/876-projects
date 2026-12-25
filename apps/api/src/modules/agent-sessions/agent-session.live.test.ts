import express from 'express'
import request from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const db = vi.hoisted(() => ({
  outlines: vi.fn(),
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
  transaction: (work: (tx: unknown) => unknown) =>
    work({ execution: { findMany: async () => [] } }),
  listOwnershipFacts: db.facts,
}))
// The queries themselves run against Postgres in session-tree.integration.test.ts.
vi.mock('./agent-session.tree-repository.js', () => ({
  listOutlines: async () =>
    ((await db.outlines()) as unknown[]).map((row) => ({
      row,
      lastMcpActivityAt: null,
    })),
  sessionDetails: async () => ({
    rows: new Map(),
    telemetryLost: new Set(),
    reports: [],
    accessRequests: [],
    stageEvents: [],
    runtimeInputs: new Map(),
  }),
}))
vi.mock('../delivery/delivery.run-evidence.js', () => ({
  listRunEvidence: async () => ({ milestones: [], attempts: [] }),
}))
vi.mock('../delivery/delivery.milestone-service.js', () => ({
  deriveRunMilestones: () => new Map(),
}))
vi.mock('../delivery/delivery.attempt-service.js', () => ({
  deriveRunAttempts: () => new Map(),
}))
vi.mock('../delivery/delivery.usage-history.js', () => ({
  pruneUsageHistoryIfDue: async () => undefined,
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
    () =>
    (
      _req: unknown,
      res: { locals: Record<string, unknown> },
      next: () => void
    ) => {
      if (res.locals.readable)
        res.locals.projectAccessScope = {
          unrestricted: false,
          readableIds: res.locals.readable,
        }
      next()
    },
}))

import { providers } from '../../providers/index.js'
import { createAgentSessionRouter } from './agent-session.routes.js'

const seconds = () => BigInt(Math.floor(Date.now() / 1000))

function row(id: string, extra: Record<string, unknown> = {}) {
  return {
    id,
    tenantId: 'tenant',
    runId: `run-${id}`,
    parentExecutionId: null,
    delegationDepth: 0,
    sessionTitle: `Work ${id}`,
    sessionStage: 'implementing',
    sessionOutcome: null,
    identitySources: {},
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
      machineId: `mach-${id}`,
      pid: 42,
      runtimeStatus: 'running',
      heartbeatAt: seconds(),
    },
    run: {
      id: `run-${id}`,
      steps: [],
      projectId: 'project',
      issueId: 'issue',
      issue: { id: 'issue', identifier: 'PRJ-1', goalId: null },
    },
    ...extra,
  }
}

const ended = (id: string) =>
  row(id, {
    status: 'completed',
    sessionOutcome: 'completed',
    finishedAt: seconds(),
  })

type Owner = {
  claim?: string
  machine?: { ownerUserId: string; visibility: string }
}

function ownedBy(owners: Record<string, Owner>) {
  db.facts.mockImplementation(async (_tenant: string, ids: string[]) =>
    ids.map((id) => {
      const owner = owners[id] ?? {}
      return {
        id,
        runtimeBinding: {
          account: `account-${id}`,
          machine: owner.machine ?? null,
        },
        issueClaims: owner.claim
          ? [
              {
                ownerUserId: owner.claim,
                ownerName: null,
                accountLabel: null,
              },
            ]
          : [],
      }
    })
  )
}

function read(
  query = '',
  organizationRole: string | null = 'member',
  locals: Record<string, unknown> = {}
) {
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
    Object.assign(res.locals, locals)
    next()
  })
  app.use('/v1/organizations/:organizationId', createAgentSessionRouter())
  return request(app).get(
    `/v1/organizations/org/delivery/agent-sessions/live${query}`
  )
}

const ids = (rows: { executionId: string }[]) =>
  rows.map((agent) => agent.executionId).sort()

beforeEach(() => {
  vi.clearAllMocks()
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
  db.outlines.mockResolvedValue([
    row('mine'),
    row('theirs'),
    row('nobody'),
    row('worker', { parentExecutionId: 'mine', delegationDepth: 1 }),
    ended('done'),
  ])
  ownedBy({ mine: { claim: 'usr_me' }, theirs: { claim: 'usr_other' } })
})

describe('GET /delivery/agent-sessions/live', () => {
  it('gives a member their own orchestrators and workers by default', async () => {
    const result = await read()

    expect(result.status).toBe(200)
    expect(result.body.data.object).toBe('list')
    expect(ids(result.body.data.data)).toEqual(['mine'])
    expect(result.body.data.data[0]).toMatchObject({
      machineId: 'mach-mine',
      account: 'account-mine',
      workers: [
        {
          executionId: 'worker',
          parentId: 'mine',
          userId: 'usr_me',
          account: 'account-worker',
        },
      ],
    })
  })

  it("leaves another's and an unowned agent's machine, account and runtime out of a member's team view", async () => {
    const result = await read('?scope=team')

    const rows = result.body.data.data as Record<string, unknown>[]
    expect(ids(rows as never)).toEqual(['mine', 'nobody', 'theirs'])
    for (const id of ['theirs', 'nobody']) {
      const agent = rows.find((item) => item.executionId === id)!
      expect(agent).not.toHaveProperty('machineId')
      expect(agent).not.toHaveProperty('account')
      expect(agent).not.toHaveProperty('runtime')
    }
    expect(rows.find((item) => item.executionId === 'theirs')).toMatchObject({
      userName: 'Ada Byron',
      harness: 'claude-code',
      state: 'active',
    })
    expect(JSON.stringify(result.body)).not.toContain('account-theirs')
    expect(JSON.stringify(result.body)).not.toContain('mach-nobody')
  })

  it.each([
    ['an organization admin', 'admin'],
    ['a service credential', null],
  ])('shows %s every machine and account', async (_who, role) => {
    const result = await read('?scope=team', role)

    expect(
      (result.body.data.data as { account: string }[]).map(
        (agent) => agent.account
      )
    ).toEqual(
      expect.arrayContaining([
        'account-mine',
        'account-theirs',
        'account-nobody',
      ])
    )
  })

  it('does not take the creator of a Run as the owner of a session on it', async () => {
    const run = { ...row('theirs').run, createdByUserId: 'usr_me' }
    db.outlines.mockResolvedValue([
      row('unclaimed', { run }),
      row('theirs', { run }),
      row('private', { run }),
    ])
    ownedBy({
      theirs: { claim: 'usr_other' },
      private: {
        machine: { ownerUserId: 'usr_other', visibility: 'private' },
      },
    })

    expect((await read()).body.data.data).toEqual([])
    const team = await read('?scope=team')
    expect(team.body.data.data).toHaveLength(3)
    expect(JSON.stringify(team.body)).not.toMatch(/account-|mach-/)
  })

  it('leaves out agents in Projects the viewer cannot read', async () => {
    const result = await read('?scope=team', 'member', {
      readable: new Set(['elsewhere']),
    })

    expect(result.body.data.data).toEqual([])
  })

  it('keeps every running agent past the session list limit', async () => {
    db.outlines.mockResolvedValue([
      ...Array.from({ length: 250 }, (_, index) => ended(`done-${index}`)),
      ...Array.from({ length: 250 }, (_, index) => row(`live-${index}`)),
    ])

    const result = await read('?scope=team', null)

    expect(result.body.data.data).toHaveLength(250)
  })

  it('refuses a query it does not know', async () => {
    const result = await read('?scope=everyone')

    expect(result.status).toBe(400)
  })
})
