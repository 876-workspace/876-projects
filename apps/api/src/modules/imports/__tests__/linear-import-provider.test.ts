import { beforeEach, describe, expect, it, vi } from 'vitest'

const TOKEN = 'lin_api_SECRET_TOKEN_12345'

const h = vi.hoisted(() => {
  process.env.SECURE_FIELD_KEY = Buffer.alloc(32, 7).toString('base64')
  const state: { job: Record<string, any> | null } = { job: null }
  const logs: unknown[][] = []
  return {
    state,
    logs,
    repository: {
      createJob: vi.fn(async (data: Record<string, any>) => {
        state.job = { ...data }
        return state.job
      }),
      retrieveJob: vi.fn(async () => state.job),
      appendFetchPage: vi.fn(
        async (
          _t: string,
          _j: string,
          page: Record<string, any>,
          progress: Record<string, any>
        ) => {
          state.job = {
            ...state.job,
            rowCount: page.rowCount,
            bundle: page.bundle,
            preview: page.preview,
            fetchStatus: progress.fetchStatus,
            ...(progress.fetchCursor === undefined
              ? {}
              : { fetchCursor: progress.fetchCursor }),
            pausedUntil: progress.pausedUntil,
          }
          return state.job
        }
      ),
      updateFetchProgress: vi.fn(
        async (_t: string, _j: string, progress: Record<string, any>) => {
          state.job = {
            ...state.job,
            fetchStatus: progress.fetchStatus,
            ...(progress.fetchCursor === undefined
              ? {}
              : { fetchCursor: progress.fetchCursor }),
            pausedUntil: progress.pausedUntil,
          }
          return state.job
        }
      ),
    },
  }
})

vi.mock('../../tenants/index.js', () => ({
  resolveTenant: vi.fn(async () => ({ id: 'ten_1' })),
}))
vi.mock('../imports.repository.js', () => h.repository)
vi.mock('../linear-people.js', () => ({
  buildPeople: vi.fn(async (_org: string, users: any[]) =>
    users.map((user) => ({
      linearId: user.id,
      name: user.name,
      email: user.email,
      userId: user.email === 'ann@x.io' ? 'user_ann' : null,
      matchedBy: user.email === 'ann@x.io' ? 'email' : null,
    }))
  ),
}))
vi.mock('../imports.service.js', () => ({
  buildPreviewRows: (rows: unknown[], start: number) =>
    rows.map((_row, i) => ({
      rowIndex: start + i,
      kind: 'work-item',
      title: 't',
      valid: true,
      errors: [],
    })),
  importRowExternalRef: (row: any) => row.workItem?.externalRef ?? null,
  summarizeLinearUnmatched: vi.fn(async (_org: string, _tenant: string, rows: any[]) => ({
    teams: [{ value: 'ENG', count: rows.length }],
    states: [],
    people: [{ value: 'ann@x.io', count: rows.length }],
  })),
}))
vi.mock('../../../platform/logger.js', () => {
  const sink = (...args: unknown[]) => h.logs.push(args)
  return {
    getLogger: () => ({ info: sink, warn: sink, error: sink, debug: sink }),
  }
})

const { startLinearImport, resumeLinearImport, linearIssueToWorkItem } = await import(
  '../linear-import-provider.js'
)
const { serializeImportJob } = await import('../imports.serializers.js')

function page(
  entity: string,
  nodes: unknown[],
  next: string | null = null,
  errors?: unknown[]
) {
  return {
    data: {
      [entity]: {
        nodes,
        pageInfo: { hasNextPage: next !== null, endCursor: next },
      },
    },
    ...(errors ? { errors } : {}),
  }
}

const empty = (entity: string) => page(entity, [])
const issueNode = (n: number, extra: Record<string, unknown> = {}) => ({
  id: `id_${n}`,
  identifier: `ENG-${n}`,
  title: `Issue ${n}`,
  priority: 2,
  url: `https://linear.app/acme/issue/ENG-${n}`,
  team: { key: 'ENG' },
  state: { name: 'Todo', type: 'unstarted' },
  assignee: { email: 'ann@x.io', name: 'Ann' },
  labels: { nodes: [{ name: 'bug' }] },
  parent: n > 1 ? { identifier: 'ENG-1' } : null,
  cycle: { number: 3, name: null, startsAt: '2026-01-01', endsAt: '2026-01-14' },
  ...extra,
})

const json = (body: unknown, init: ResponseInit = {}) =>
  new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'content-type': 'application/json' },
    ...init,
  })

const fetchMock = vi.fn()

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('fetch', fetchMock)
  fetchMock.mockReset()
  h.state.job = null
  h.logs.length = 0
})

type Router = Record<string, Record<string, () => Response>>

/** Serves pages by entity and `after` cursor; unknown entities return an empty page. */
function route(pages: Router = {}) {
  fetchMock.mockImplementation(async (_url: string, init: { body: string }) => {
    const { query, variables } = JSON.parse(init.body) as {
      query: string
      variables: { after: string | null }
    }
    const entity = /\{ (\w+)\(first/.exec(query)![1]!
    const served = pages[entity]?.[String(variables.after)]
    return served ? served() : json(empty(entity))
  })
}

const calls = (entity: string) =>
  fetchMock.mock.calls
    .map((call) => JSON.parse(call[1].body))
    .filter((body) => body.query.includes(`${entity}(first`))

describe('Linear import fetch', () => {
  it('retains both directions of relations', () => {
    const item = linearIssueToWorkItem(issueNode(1, {
      relations: { nodes: [{ type: 'blocks', relatedIssue: { identifier: 'ENG-2' } }] },
      inverseRelations: { nodes: [
        { type: 'blocks', issue: { identifier: 'ENG-3' } },
        { type: 'duplicate', issue: { identifier: 'ENG-4' } },
      ], pageInfo: { hasNextPage: true } },
    }), null)
    expect(item.linear?.relations).toEqual([
      { type: 'blocks', targetRef: 'ENG-2' },
      { type: 'blocked-by', targetRef: 'ENG-3' },
      { type: 'duplicated-by', targetRef: 'ENG-4' },
    ])
    expect(item.warnings?.[0]).toContain('truncated')
  })
  it('fetches all forward and inverse relation pages before saving the issue', async () => {
    route({ issues: { null: () => json(page('issues', [issueNode(1, {
      relations: { nodes: [{ type: 'blocks', relatedIssue: { identifier: 'ENG-2' } }], pageInfo: { hasNextPage: true, endCursor: 'forward' } },
      inverseRelations: { nodes: [], pageInfo: { hasNextPage: true, endCursor: 'inverse' } },
    })])) } })
    const base = fetchMock.getMockImplementation()!
    fetchMock.mockImplementation(async (url, init) => {
      const { query, variables } = JSON.parse(init.body)
      if (query.includes('query ImportConnection')) {
        const field = query.includes('inverseRelations(') ? 'inverseRelations' : 'relations'
        expect(variables.id).toBe('id_1')
        return json({ data: { issue: { [field]: {
          nodes: field === 'relations'
            ? [{ type: 'related', relatedIssue: { identifier: 'ENG-3' } }]
            : [{ type: 'blocks', issue: { identifier: 'ENG-4' } }],
          pageInfo: { hasNextPage: false, endCursor: null },
        } } } })
      }
      return base(url, init)
    })
    const started = await startLinearImport('org_1', { token: TOKEN })
    await resumeLinearImport('org_1', started.data!.id)
    const item = h.state.job!.bundle.rows[0].workItem
    expect(item.linear.relations).toEqual([
      { type: 'blocks', targetRef: 'ENG-2' },
      { type: 'related', targetRef: 'ENG-3' },
      { type: 'blocked-by', targetRef: 'ENG-4' },
    ])
    expect(item.warnings).toBeNull()
  })
  it('paginates references then issues, and converts to import work items', async () => {
    route({
      issues: {
        null: () => json(page('issues', [issueNode(1)], 'cur_1')),
        cur_1: () => json(page('issues', [issueNode(2)], null)),
      },
    })
    const started = await startLinearImport('org_1', {
      token: TOKEN,
      linearWorkspaceSlug: 'acme',
    })
    // 5 pages per call: five reference entities, then the job is still fetching.
    expect(started.data?.fetchStatus).toBe('fetching')
    expect(fetchMock).toHaveBeenCalledTimes(5)
    expect((h.state.job!.fetchCursor as any).phase).toBe('initiatives')

    const done = await resumeLinearImport('org_1', started.data!.id)
    expect(calls('issues').map((body) => body.variables)).toEqual([
      { first: 50, after: null },
      { first: 50, after: 'cur_1' },
    ])
    expect(done.data?.fetchStatus).toBe('complete')
    expect(done.data?.rowCount).toBe(2)
    expect(h.state.job!.fetchCursor).toBeNull()
    expect(done.data?.notes.join('\n')).toContain('2 issues')
    expect((h.state.job!.preview as any).unmatched).toEqual({
      teams: [{ value: 'ENG', count: 2 }],
      states: [],
      people: [{ value: 'ann@x.io', count: 2 }],
    })
    expect(done.data?.notes).toContain("Unmatched Team 'ENG': 2 row(s).")
    const rows = (h.state.job!.bundle as any).rows
    expect(rows[1].workItem).toMatchObject({
      title: 'Issue 2',
      externalRef: 'ENG-2',
      priority: 'high',
      labels: ['bug'],
      linear: {
        teamKey: 'ENG',
        sourceUrl: 'https://linear.app/acme/issue/ENG-2',
        parentRef: 'ENG-1',
        assignee: 'ann@x.io',
        cycleNumber: '3',
      },
    })
    const request = fetchMock.mock.calls[0]!
    expect(request[0]).toBe('https://api.linear.app/graphql')
    expect(request[1].headers.authorization).toBe(TOKEN)
  })

  it('keeps teams, projects, initiatives, milestones and people as reference data and maps comments and attachments', async () => {
    route({
      teams: { null: () => json(page('teams', [{ id: 't1', key: 'ENG', name: 'Eng', private: true }])) },
      projects: { null: () => json(page('projects', [{ id: 'p1', name: 'Alpha', teams: { nodes: [{ key: 'ENG' }] } }])) },
      initiatives: { null: () => json(page('initiatives', [{ id: 'i1', name: 'Growth', description: 'd', status: 'Active', targetDate: '2026-06-30', projects: { nodes: [{ id: 'p1' }] } }])) },
      projectMilestones: { null: () => json(page('projectMilestones', [{ id: 'm1', name: 'Beta', description: null, targetDate: null, project: { id: 'p1' } }])) },
      users: { null: () => json(page('users', [{ id: 'u1', name: 'Ann', email: 'ann@x.io' }])) },
      issues: { null: () => json(page('issues', [issueNode(1, {
        assignee: { id: 'u1', email: 'ann@x.io', name: 'Ann' },
        comments: { nodes: [{ id: 'c1', body: 'hello', createdAt: '2026-02-01T00:00:00Z', user: { id: 'u2', name: 'Bob', email: 'bob@x.io' } }], pageInfo: { hasNextPage: false } },
        attachments: { nodes: [{ id: 'a1', title: 'Spec', url: 'https://example.com/spec.pdf' }], pageInfo: { hasNextPage: false } },
      })])) },
    })
    const started = await startLinearImport('org_1', { token: TOKEN })
    await resumeLinearImport('org_1', started.data!.id)
    const refs = (h.state.job!.bundle as any).linear
    expect(refs.teams).toEqual([{ id: 't1', key: 'ENG', name: 'Eng', private: true }])
    expect(refs.projects).toEqual([{ id: 'p1', name: 'Alpha', teamKeys: ['ENG'] }])
    expect(refs.initiatives[0]).toMatchObject({ id: 'i1', status: 'Active', projectIds: ['p1'] })
    expect(refs.milestones[0]).toMatchObject({ id: 'm1', projectId: 'p1' })
    // Users also come from issue assignees and comment authors.
    expect(refs.users.map((user: any) => user.id).sort()).toEqual(['u1', 'u2'])
    const item = (h.state.job!.bundle as any).rows[0].workItem
    expect(item.linear.comments).toEqual([
      { id: 'c1', body: 'hello', createdAt: expect.any(Number), authorId: 'u2', authorName: 'Bob', authorEmail: 'bob@x.io' },
    ])
    expect(item.linear.attachments).toEqual([{ id: 'a1', title: 'Spec', url: 'https://example.com/spec.pdf' }])
    expect(item.linear.assigneeId).toBe('u1')
    const people = (h.state.job!.preview as any).people
    expect(people.find((person: any) => person.linearId === 'u1')).toMatchObject({ userId: 'user_ann', matchedBy: 'email' })
    expect(people.find((person: any) => person.linearId === 'u2')).toMatchObject({ userId: null, matchedBy: null })
  })

  it('pages comments and attachments to the end before saving the issue', async () => {
    route({ issues: { null: () => json(page('issues', [issueNode(1, {
      comments: { nodes: [{ id: 'c1', body: 'one', user: null }], pageInfo: { hasNextPage: true, endCursor: 'cc' } },
      attachments: { nodes: [], pageInfo: { hasNextPage: true, endCursor: 'aa' } },
    })])) } })
    const base = fetchMock.getMockImplementation()!
    fetchMock.mockImplementation(async (url, init) => {
      const { query } = JSON.parse(init.body)
      if (query.includes('query ImportConnection')) {
        const comments = query.includes('comments(')
        return json({ data: { issue: { [comments ? 'comments' : 'attachments']: {
          nodes: comments ? [{ id: 'c2', body: 'two', user: null }] : [{ id: 'a1', title: 't', url: 'https://example.com/a.png' }],
          pageInfo: { hasNextPage: false, endCursor: null },
        } } } })
      }
      return base(url, init)
    })
    const started = await startLinearImport('org_1', { token: TOKEN })
    await resumeLinearImport('org_1', started.data!.id)
    const item = (h.state.job!.bundle as any).rows[0].workItem
    expect(item.linear.comments.map((comment: any) => comment.id)).toEqual(['c1', 'c2'])
    expect(item.linear.attachments).toHaveLength(1)
  })

  it('does not fabricate a URL when Linear returns none and no slug is given', async () => {
    route({
      issues: {
        null: () =>
          json(
            page('issues', [issueNode(1, { url: undefined }), issueNode(2, { url: undefined })])
          ),
      },
    })
    const started = await startLinearImport('org_1', { token: TOKEN })
    await resumeLinearImport('org_1', started.data!.id)
    const rows = (h.state.job!.bundle as any).rows
    expect(rows[0].workItem.linear.sourceUrl).toBeNull()
  })

  it('sends OAuth tokens as Bearer', async () => {
    route()
    await startLinearImport('org_1', { token: TOKEN, tokenType: 'oauth' })
    expect(fetchMock.mock.calls[0]![1].headers.authorization).toBe(
      `Bearer ${TOKEN}`
    )
  })

  it('pauses on HTTP 429 mid-issues, keeps the cursor, and resumes from it', async () => {
    let limited = true
    route({
      issues: {
        null: () => json(page('issues', [issueNode(1)], 'cur_1')),
        cur_1: () =>
          limited
            ? new Response('{}', { status: 429, headers: { 'retry-after': '120' } })
            : json(page('issues', [issueNode(2)], null)),
      },
    })
    const before = Math.floor(Date.now() / 1000)
    const started = await startLinearImport('org_1', { token: TOKEN })
    const paused = await resumeLinearImport('org_1', started.data!.id)
    expect(paused.data?.fetchStatus).toBe('paused')
    expect(paused.data!.pausedUntil!).toBeGreaterThanOrEqual(before + 120)
    expect((h.state.job!.fetchCursor as any)).toMatchObject({
      phase: 'issues',
      after: 'cur_1',
    })
    expect(paused.data?.rowCount).toBe(1)

    // Still inside the window: no network call.
    fetchMock.mockClear()
    await resumeLinearImport('org_1', started.data!.id)
    expect(fetchMock).not.toHaveBeenCalled()

    // Window over: resumes at the checkpoint, not from the start.
    limited = false
    h.state.job!.pausedUntil = BigInt(before - 1)
    const resumed = await resumeLinearImport('org_1', started.data!.id)
    expect(calls('issues').map((body) => body.variables.after)).toEqual([
      'cur_1',
    ])
    expect(calls('teams')).toHaveLength(0)
    expect(resumed.data?.fetchStatus).toBe('complete')
    expect(resumed.data?.rowCount).toBe(2)
  })

  it('pauses on a GraphQL RATELIMITED error using X-RateLimit-Requests-Reset (ms)', async () => {
    const resetMs = Date.now() + 90_000
    route({
      teams: {
        null: () =>
          json(
            { errors: [{ message: 'slow down', extensions: { code: 'RATELIMITED' } }] },
            { status: 400, headers: { 'x-ratelimit-requests-reset': String(resetMs) } }
          ),
      },
    })
    const started = await startLinearImport('org_1', { token: TOKEN })
    expect(started.data?.fetchStatus).toBe('paused')
    expect(started.data?.pausedUntil).toBe(Math.ceil(resetMs / 1000))
  })

  it('records partial GraphQL errors per entity and keeps going', async () => {
    route({
      teams: {
        null: () =>
          json({
            data: { teams: null },
            errors: [{ message: 'Teams are not available' }],
          }),
      },
    })
    const started = await startLinearImport('org_1', { token: TOKEN })
    expect(started.data?.notes).toContain(
      'Linear teams: Teams are not available'
    )
    expect((h.state.job!.fetchCursor as any).phase).not.toBe('teams')
  })

  it('keeps usable issue nodes next to a partial error', async () => {
    route({
      issues: {
        null: () =>
          json(page('issues', [issueNode(1)], null, [{ message: 'one node failed' }])),
      },
    })
    const started = await startLinearImport('org_1', { token: TOKEN })
    await resumeLinearImport('org_1', started.data!.id)
    expect(h.state.job!.rowCount).toBe(1)
    expect((h.state.job!.preview as any).notes).toContain(
      'Linear issues: one node failed'
    )
  })

  it('fails with an unauthorized error and drops the sealed token', async () => {
    fetchMock.mockResolvedValueOnce(new Response('{}', { status: 401 }))
    const result = await startLinearImport('org_1', { token: TOKEN })
    expect(result.error?.code).toBe('projects/linear-unauthorized')
    expect(h.state.job!.fetchStatus).toBe('failed')
    expect(h.state.job!.fetchCursor).toBeNull()
  })
})

describe('Linear token handling', () => {
  const plain = (value: unknown) =>
    JSON.stringify(value, (_k, v) => (typeof v === 'bigint' ? v.toString() : v))

  it('never appears in logs, errors, stored job or serialized output', async () => {
    fetchMock
      .mockResolvedValueOnce(
        json({
          data: { teams: null },
          errors: [{ message: `bad header ${TOKEN}` }],
        })
      )
      .mockResolvedValueOnce(new Response('{}', { status: 429 }))
    const started = await startLinearImport('org_1', { token: TOKEN })
    expect(started.data?.fetchStatus).toBe('paused')
    expect(plain(h.state.job)).not.toContain(TOKEN)
    expect((h.state.job!.fetchCursor as any).sealedToken.ciphertext).toBeTruthy()
    expect(plain(started)).not.toContain(TOKEN)
    expect(plain(serializeImportJob(h.state.job as any))).not.toContain(TOKEN)

    // The next request fails with a network error that carries the token.
    h.state.job!.pausedUntil = BigInt(0)
    fetchMock.mockRejectedValueOnce(new Error(`socket error for ${TOKEN}`))
    const failed = await resumeLinearImport('org_1', started.data!.id)
    expect(failed.error?.code).toBe('projects/linear-unavailable')
    expect(plain(failed)).not.toContain(TOKEN)
    expect(plain(h.logs)).not.toContain(TOKEN)
    expect(plain(h.state.job)).not.toContain(TOKEN)
    expect(h.state.job!.fetchCursor).toBeNull()
  })
})
