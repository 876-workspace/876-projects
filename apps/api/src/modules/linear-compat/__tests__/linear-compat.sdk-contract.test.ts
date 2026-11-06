import type { AddressInfo } from 'node:net'
import type { Server } from 'node:http'

import { LinearClient } from '@linear/sdk'
import express from 'express'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { errorHandler } from '../../../http/error-handler.js'
import { hashIntegrationSecret } from '../../integration/integration.guard.js'

const m = vi.hoisted(() => ({
  teams: { listIntegrationVisibleTeams: vi.fn() },
  issues: {
    list: vi.fn(),
    retrieve: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    createIssueBodySchema: { safeParse: (data: unknown) => ({ success: true, data }) },
    updateIssueBodySchema: { safeParse: (data: unknown) => ({ success: true, data }) },
  },
  comments: { list: vi.fn(), create: vi.fn() },
  labels: { list: vi.fn() },
  projects: { list: vi.fn(), retrieve: vi.fn() },
  work: {
    cycles: { listCycles: vi.fn() },
    listEffectiveWorkflowStates: vi.fn(),
    serializeWorkflowState: vi.fn((row: unknown) => row),
  },
  repo: { retrieveClient: vi.fn(), markClientUsed: vi.fn() },
}))

vi.mock('../../teams/index.js', () => m.teams)
vi.mock('../../issues/index.js', () => m.issues)
vi.mock('../../comments/index.js', () => m.comments)
vi.mock('../../labels/index.js', () => m.labels)
vi.mock('../../projects/index.js', () => m.projects)
vi.mock('../../work-structure/index.js', () => m.work)
vi.mock('../../integration/integration.repository.js', () => m.repo)
vi.mock('../../tenants/index.js', () => ({
  resolveTenant: async () => ({ id: 'ten_1' }),
}))
vi.mock('../../tenants/tenants.repository.js', () => ({
  retrieveByOrganization: vi.fn(async () => ({ id: 'ten_1' })),
}))

const { createLinearCompatRouter, LINEAR_COMPAT_PATH } = await import(
  '../linear-compat.routes.js'
)

const SECRET = 'sekret'
const KEY = `intc_1.${SECRET}`
const NOW = 1_700_000_000

const team = { id: 'team_1', key: 'ENG', name: 'Eng', description: null, createdAt: NOW, updatedAt: NOW }
const label = { id: 'lbl_1', name: 'bug', color: '#f00', description: null, createdAt: NOW, updatedAt: NOW }
const issue = (n: number, extra: Record<string, unknown> = {}) => ({
  id: `iss_${n}`,
  identifier: `ENG-${n}`,
  number: n,
  title: `Issue ${n}`,
  description: null,
  priority: 'high',
  createdAt: NOW + n,
  updatedAt: NOW + n,
  state: { id: 'st_1', name: 'Todo', category: 'unstarted', color: '#999', position: 1, createdAt: NOW, updatedAt: NOW },
  teamId: 'team_1',
  assigneeUserId: null,
  projectId: 'prj_1',
  cycleId: 'cyc_1',
  labels: [label],
  ...extra,
})
const project = { id: 'prj_1', name: 'Proj', description: null, createdAt: NOW, updatedAt: NOW }
const cycle = { id: 'cyc_1', number: 1, name: 'C1', startsAt: NOW, endsAt: NOW + 100, completedAt: null, createdAt: NOW, updatedAt: NOW }

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any

let server: Server
let url: string
let scopes: string[]

const client = (apiKey = KEY) => new LinearClient({ apiKey, apiUrl: url })
const raw = (query: string, variables?: Record<string, unknown>, apiKey?: string) =>
  client(apiKey).client.rawRequest<Any, Any>(query, variables)

/**
 * The SDK surfaces a GraphQL error as a LinearError with its message but drops
 * extensions.code, so the "Unsupported:" message is asserted through the SDK
 * and the UNSUPPORTED code is asserted on the same document over the wire.
 */
async function unsupported(query: string, variables?: Record<string, unknown>) {
  const error = await raw(query, variables).then(
    () => null,
    (e: Error) => e
  )
  expect(error).not.toBeNull()
  expect(String(error?.message)).toContain('Unsupported:')
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: KEY },
    body: JSON.stringify({ query, variables }),
  })
  const body: Any = await response.json()
  expect(body.errors[0].extensions.code).toBe('UNSUPPORTED')
  expect(body.data ?? null).toBeNull()
}

beforeAll(async () => {
  const app = express()
  app.use(express.json())
  app.use(createLinearCompatRouter())
  app.use(errorHandler)
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => resolve())
  })
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}${LINEAR_COMPAT_PATH}`
})
afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())))

beforeEach(() => {
  scopes = ['projects:read', 'projects:write']
  m.repo.retrieveClient.mockImplementation(async (id: string) =>
    id === 'intc_1'
      ? {
          id,
          name: 'Importer',
          tenantId: 'ten_1',
          organizationId: 'org_1',
          secretHash: hashIntegrationSecret(SECRET),
          revokedAt: null,
          scopes,
        }
      : null
  )
  m.repo.markClientUsed.mockResolvedValue(undefined)
  m.teams.listIntegrationVisibleTeams.mockResolvedValue([team])
  m.projects.list.mockResolvedValue({ data: { items: [project], hasMore: false }, error: null })
  m.work.cycles.listCycles.mockResolvedValue({ data: [cycle], error: null })
  m.labels.list.mockResolvedValue({ data: [label], error: null })
  m.work.listEffectiveWorkflowStates.mockResolvedValue([])
})

describe('@linear/sdk against the Linear-compatible endpoint', () => {
  it('authenticates with the raw 876 credential and answers viewer from it', async () => {
    const res = await raw('{ viewer { id name } }')
    expect(res.data.viewer).toEqual({ id: 'intc_1', name: 'Importer' })
    expect(m.repo.retrieveClient).toHaveBeenCalledWith('intc_1')
  })

  it('accepts an explicit Bearer prefix too', async () => {
    const res = await raw('{ viewer { id } }', undefined, `Bearer ${KEY}`)
    expect(res.data.viewer.id).toBe('intc_1')
  })

  it('rejects a wrong or unknown credential', async () => {
    await expect(raw('{ viewer { id } }', undefined, 'intc_1.nope')).rejects.toBeTruthy()
    await expect(raw('{ viewer { id } }', undefined, 'intc_9.x')).rejects.toBeTruthy()
  })

  it('takes tenant identity only from the credential, not the request', async () => {
    await raw('{ teams { nodes { id } } }')
    expect(m.teams.listIntegrationVisibleTeams).toHaveBeenCalledWith('ten_1')
  })

  it('lists teams and projects, cycles, labels', async () => {
    const res = await raw(`{
      teams { nodes { id key name } }
      projects { nodes { id name } }
      cycles { nodes { id number } }
      issueLabels { nodes { id name } }
    }`)
    expect(res.data.teams.nodes).toEqual([{ id: 'team_1', key: 'ENG', name: 'Eng' }])
    expect(res.data.projects.nodes).toEqual([{ id: 'prj_1', name: 'Proj' }])
    expect(res.data.cycles.nodes).toEqual([{ id: 'cyc_1', number: 1 }])
    expect(res.data.issueLabels.nodes).toEqual([{ id: 'lbl_1', name: 'bug' }])
  })

  it('lists and gets issues with relations and numeric priority', async () => {
    m.issues.list.mockResolvedValue({ data: { items: [issue(1)], hasMore: false }, error: null })
    m.issues.retrieve.mockResolvedValue({ data: issue(1), error: null })
    const list = await raw(`{ issues(first: 10) { nodes {
      id identifier priority state { name type } team { key } project { name } cycle { number }
      labels { nodes { name } } } } }`)
    expect(list.data.issues.nodes[0]).toMatchObject({
      identifier: 'ENG-1',
      priority: 2,
      state: { name: 'Todo', type: 'unstarted' },
      team: { key: 'ENG' },
      project: { name: 'Proj' },
      cycle: { number: 1 },
      labels: { nodes: [{ name: 'bug' }] },
    })
    const one = await raw('query($id: String!) { issue(id: $id) { id title } }', { id: 'ENG-1' })
    expect(one.data.issue).toEqual({ id: 'iss_1', title: 'Issue 1' })
  })

  it('paginates issues with cursors', async () => {
    m.issues.list
      .mockResolvedValueOnce({ data: { items: [issue(2)], hasMore: true }, error: null })
      .mockResolvedValueOnce({ data: { items: [issue(1)], hasMore: false }, error: null })
    const first = await raw('{ issues(first: 1) { nodes { id } pageInfo { hasNextPage endCursor } } }')
    expect(first.data.issues.pageInfo.hasNextPage).toBe(true)
    const after = first.data.issues.pageInfo.endCursor
    const second = await raw(
      'query($after: String) { issues(first: 1, after: $after) { nodes { id } pageInfo { hasNextPage } } }',
      { after }
    )
    expect(second.data.issues.nodes).toEqual([{ id: 'iss_1' }])
    expect(second.data.issues.pageInfo.hasNextPage).toBe(false)
    expect(m.issues.list.mock.calls[1]![1]).toMatchObject({ starting_after: 'iss_2' })
  })

  it('paginates in-memory connections (teams) with cursors', async () => {
    m.teams.listIntegrationVisibleTeams.mockResolvedValue([
      { ...team, id: 'team_a', createdAt: NOW + 2 },
      { ...team, id: 'team_b', createdAt: NOW + 1 },
    ])
    const first = await raw('{ teams(first: 1) { nodes { id } pageInfo { hasNextPage endCursor } } }')
    expect(first.data.teams.nodes).toEqual([{ id: 'team_a' }])
    const second = await raw(
      'query($a: String) { teams(first: 1, after: $a) { nodes { id } pageInfo { hasNextPage } } }',
      { a: first.data.teams.pageInfo.endCursor }
    )
    expect(second.data.teams.nodes).toEqual([{ id: 'team_b' }])
    expect(second.data.teams.pageInfo.hasNextPage).toBe(false)
  })

  it('creates an issue as the credential and returns it', async () => {
    m.issues.create.mockResolvedValue({ data: { id: 'iss_5' }, error: null })
    m.issues.retrieve.mockResolvedValue({ data: issue(5), error: null })
    const res = await raw(
      `mutation($input: IssueCreateInput!) { issueCreate(input: $input) { success issue { id title } } }`,
      { input: { teamId: 'team_1', title: 'Issue 5', priority: 2 } }
    )
    expect(res.data.issueCreate).toEqual({ success: true, issue: { id: 'iss_5', title: 'Issue 5' } })
    expect(m.issues.create.mock.calls[0]![1]).toMatchObject({
      teamId: 'team_1',
      priority: 'high',
      actor: { type: 'system', id: 'intc_1' },
    })
  })

  it('updates an issue', async () => {
    m.issues.retrieve.mockResolvedValue({ data: issue(1), error: null })
    m.issues.update.mockResolvedValue({ data: { id: 'iss_1' }, error: null })
    const res = await raw(
      `mutation($id: String!, $input: IssueUpdateInput!) { issueUpdate(id: $id, input: $input) { success issue { id } } }`,
      { id: 'iss_1', input: { title: 'New', priority: 1 } }
    )
    expect(res.data.issueUpdate.success).toBe(true)
    expect(m.issues.update).toHaveBeenCalledWith(
      'org_1',
      'iss_1',
      expect.objectContaining({ title: 'New', priority: 'urgent' })
    )
  })

  it('lists and creates comments', async () => {
    m.issues.retrieve.mockResolvedValue({ data: issue(1), error: null })
    const c = { id: 'cmt_1', issueId: 'iss_1', authorUserId: null, body: 'hi', createdAt: NOW, updatedAt: NOW }
    m.comments.list.mockResolvedValue({ data: { items: [c], hasMore: false }, error: null })
    m.comments.create.mockResolvedValue({ data: c, error: null })
    const list = await raw(
      `{ comments(filter: { issue: { id: { eq: "iss_1" } } }) { nodes { id body } } }`
    )
    expect(list.data.comments.nodes).toEqual([{ id: 'cmt_1', body: 'hi' }])
    const created = await raw(
      `mutation { commentCreate(input: { issueId: "iss_1", body: "hi" }) { success comment { id } } }`
    )
    expect(created.data.commentCreate).toEqual({ success: true, comment: { id: 'cmt_1' } })
    expect(m.comments.create.mock.calls[0]![3]).toEqual({ type: 'system', id: 'intc_1' })
  })

  it('enforces credential scopes', async () => {
    scopes = ['projects:read']
    await expect(
      raw(`mutation { commentCreate(input: { issueId: "iss_1", body: "x" }) { success } }`)
    ).rejects.toBeTruthy()
    expect(m.comments.create).not.toHaveBeenCalled()
  })

  describe('UNSUPPORTED surface', () => {
    it('users query', () => unsupported('{ users { nodes { id } } }'))
    it('user query', () => unsupported('{ user(id: "u") { id } }'))
    it('subscriptions', () => unsupported('subscription { issueCreated { id } }'))
    it('unknown fields', () => unsupported('{ viewer { admin } }'))
    it('unknown arguments', () => unsupported('{ teams(includeArchived: true) { nodes { id } } }'))
    it('unsupported mutation input fields', async () => {
      await unsupported(
        `mutation { issueCreate(input: { teamId: "team_1", title: "t", dueDate: "2030-01-01" }) { success } }`
      )
      expect(m.issues.create).not.toHaveBeenCalled()
    })
    it('typed SDK helpers request fields outside the subset', async () => {
      await expect(client().viewer).rejects.toBeTruthy()
    })
    it('Linear-hosted attachments', () =>
      unsupported('{ issue(id: "iss_1") { attachments { nodes { id } } } }'))
  })
})
