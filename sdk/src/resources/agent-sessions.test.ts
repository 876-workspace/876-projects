import { beforeEach, describe, expect, it, vi } from 'vitest'
import { testCredential } from '../test-credential.js'
vi.mock('server-only', () => ({}))
import { create876ProjectsClient } from '../client.js'
const emptyField = { value: null, source: null }
const session = {
  id: 'session',
  rootId: 'session',
  parentId: null,
  depth: 0,
  projectId: 'project',
  issueId: 'issue',
  issueKey: 'PRJ-1',
  runId: 'run',
  goalId: null,
  title: 'Implement',
  stage: 'implementing',
  state: 'active',
  outcome: null,
  summary: null,
  note: null,
  identity: {
    harness: emptyField,
    harnessVersion: emptyField,
    model: emptyField,
    reasoningEffort: emptyField,
    role: 'implementer',
  },
  taskCounts: { total: 0, done: 0 },
  currentTask: null,
  startedAt: '2026-10-24T00:00:00Z',
  lastActivityAt: null,
  endedAt: null,
  changedPaths: ['a.ts'],
}
const response = (data: unknown) =>
  new Response(JSON.stringify({ data, error: null }), {
    headers: { 'content-type': 'application/json' },
  })
describe('agent session resource', () => {
  const fetch = vi.fn<typeof globalThis.fetch>()
  const client = create876ProjectsClient({
    baseUrl: 'http://projects.test',
    credential: testCredential().credential,
    fetch,
    agentSessionId: 'default-session',
  })
  beforeEach(() => fetch.mockReset())
  it('preserves delegated assignment and runtime information', async () => {
    fetch.mockResolvedValue(
      response({
        ...session,
        assignment: {
          task: { id: 'task', title: 'Build API' },
          brief: { id: 'brief', title: 'API brief' },
        },
        runtime: {
          provider: 'host',
          authority: 'external',
          accessMode: 'standard',
        },
      })
    )
    const result = await client.agentSessions.retrieve('org', 'session')
    expect(result.data).toMatchObject({
      assignment: {
        task: { title: 'Build API' },
        brief: { title: 'API brief' },
      },
      runtime: {
        provider: 'host',
        authority: 'external',
        accessMode: 'standard',
      },
    })
  })
  it('summarizes direct children and flags partial or silent work', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-10-24T00:20:00Z'))
    const children = [
      {
        executionId: 'partial',
        issue: 'PRJ-1',
        state: 'ended',
        stage: 'implementing',
        outcome: 'handed_off',
        reportResult: 'partial',
        summary: 'Blocked on access',
        lastActivityAgeSeconds: 1200,
        attention: true,
      },
      {
        executionId: 'silent',
        issue: 'PRJ-1',
        state: 'active',
        stage: 'implementing',
        outcome: null,
        reportResult: null,
        summary: null,
        lastActivityAgeSeconds: 1200,
        attention: true,
      },
    ]
    fetch.mockResolvedValue(response(children))
    const result = await client.agentSessions.orchestrationStatus(
      'org',
      'session'
    )
    expect(result.error).toBeNull()
    expect(result.data).toEqual(children)
    expect(fetch.mock.calls[0]?.[0]).toContain(
      '/agent-sessions/session/orchestration-status'
    )
    vi.useRealTimers()
  })
  it('preserves task issue and worker links in updates and reads', async () => {
    const tasks = [
      {
        id: 'task',
        title: 'Implement',
        status: 'in_progress' as const,
        position: 0,
        issueId: 'issue-child',
        workerExecutions: [
          {
            id: 'worker',
            issueId: 'issue-child',
            status: 'running',
            stage: 'verifying',
            stepId: 'step',
            briefId: 'brief',
          },
        ],
        workerStatus: 'running',
      },
    ]
    fetch.mockResolvedValue(response({ ...session, tasks }))
    const input = {
      tasks: [
        {
          title: 'Implement',
          status: 'in_progress' as const,
          issueId: 'issue-child',
          workerExecutionIds: ['worker'],
        },
      ],
    }
    expect(
      (await client.agentSessions.update('org', 'session', input)).data?.tasks
    ).toEqual(tasks)
    expect(fetch).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ body: JSON.stringify(input) })
    )
  })
  it('starts with the body and client activity header', async () => {
    fetch.mockResolvedValue(
      response({ session, url: '/agents', workerBrief: 'Workers' })
    )
    expect(
      (
        await client.agentSessions.start('org', {
          title: 'Implement',
          projectKey: 'PRJ',
        })
      ).data?.session.id
    ).toBe('session')
    expect(fetch).toHaveBeenCalledWith(
      'http://projects.test/v1/organizations/org/delivery/agent-sessions',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ title: 'Implement', projectKey: 'PRJ' }),
        headers: expect.objectContaining({
          'x-876-agent-session': 'default-session',
        }),
      })
    )
  })
  it('lists with filters and reads a getter session on every request', async () => {
    const current: string | undefined = 'worker'
    const switching = create876ProjectsClient({
      baseUrl: 'http://projects.test',
      credential: testCredential().credential,
      fetch,
      agentSessionId: () => current,
    })
    fetch.mockResolvedValue(response({ sessions: [session] }))
    const result = await switching.agentSessions.list('org', {
      state: 'all',
      limit: 20,
    })
    expect(result.data?.sessions).toHaveLength(1)
    expect(fetch).toHaveBeenCalledWith(
      'http://projects.test/v1/organizations/org/delivery/agent-sessions?state=all&limit=20',
      expect.objectContaining({
        headers: expect.objectContaining({ 'x-876-agent-session': 'worker' }),
      })
    )
  })
  it('parses the server progress signal on sessions', async () => {
    fetch.mockResolvedValue(
      response({ sessions: [{ ...session, progressStatus: 'telemetry_lost' }] })
    )
    const result = await client.agentSessions.list('org', { state: 'all' })
    expect(result.data?.sessions[0]?.progressStatus).toBe('telemetry_lost')
  })
  it('preserves ordered stage history from the server', async () => {
    const stageHistory = [
      { stage: 'implementing', at: '2026-10-24T00:00:00Z' },
      { stage: 'verifying', at: '2026-10-24T00:01:00Z' },
      { stage: 'implementing', at: '2026-10-24T00:02:00Z' },
    ]
    fetch.mockResolvedValue(
      response({ sessions: [{ ...session, stageHistory }] })
    )
    const result = await client.agentSessions.list('org')
    expect(result.error).toBeNull()
    expect(result.data?.sessions[0]?.stageHistory).toEqual(stageHistory)
  })
  it('preserves earned milestones from the server', async () => {
    const milestones = [
      {
        kind: 'report-filed',
        at: 1,
        source: {
          type: 'execution-report',
          id: 'report',
          url: '/reports/report',
        },
      },
    ]
    fetch.mockResolvedValue(
      response({ sessions: [{ ...session, milestones }] })
    )
    const result = await client.agentSessions.list('org')
    expect(result.error).toBeNull()
    expect(result.data?.sessions[0]?.milestones).toEqual(milestones)
  })
  it('preserves worker attempts from the server', async () => {
    const attempts = [
      {
        issueId: 'issue',
        executionId: 'worker',
        number: 2,
        outcome: null,
        briefId: null,
        predecessorBriefId: null,
        continuationReason: null,
      },
    ]
    fetch.mockResolvedValue(response({ sessions: [{ ...session, attempts }] }))
    const result = await client.agentSessions.list('org')
    expect(result.error).toBeNull()
    expect(result.data?.sessions[0]?.attempts).toEqual(attempts)
  })
  it.each(['retrieve', 'update', 'end'] as const)(
    '%s uses the session path',
    async (method) => {
      fetch.mockResolvedValue(response(session))
      const result =
        method === 'retrieve'
          ? await client.agentSessions.retrieve('org', 'a/b')
          : method === 'update'
            ? await client.agentSessions.update('org', 'a/b', {
                note: 'Working',
              })
            : await client.agentSessions.end('org', 'a/b', {
                outcome: 'completed',
                summary: 'Done',
                changedPaths: ['a.ts'],
              })
      expect(result.error).toBeNull()
      expect(result.data?.changedPaths).toEqual(['a.ts'])
      if (method === 'end')
        expect(JSON.parse(fetch.mock.calls[0]![1]!.body as string)).toEqual({
          outcome: 'completed',
          summary: 'Done',
          changedPaths: ['a.ts'],
        })
      expect(fetch).toHaveBeenCalledWith(
        `http://projects.test/v1/organizations/org/delivery/agent-sessions/a%2Fb${method === 'retrieve' ? '' : '/' + method}`,
        expect.objectContaining({
          method: method === 'retrieve' ? 'GET' : 'POST',
        })
      )
    }
  )
  it('sends endReason and endDetail on end and parses a stored end reason', async () => {
    fetch.mockResolvedValue(
      response({
        ...session,
        outcome: 'failed',
        endReason: { reason: 'auto-ended', detail: null },
      })
    )
    const result = await client.agentSessions.end('org', 'a', {
      outcome: 'failed',
      summary: 'Stopped',
      endReason: 'usage-limit',
      endDetail: 'Limit reached',
    })
    expect(JSON.parse(fetch.mock.calls[0]![1]!.body as string)).toEqual({
      outcome: 'failed',
      summary: 'Stopped',
      endReason: 'usage-limit',
      endDetail: 'Limit reached',
    })
    expect(result.error).toBeNull()
    expect(result.data?.endReason).toEqual({
      reason: 'auto-ended',
      detail: null,
    })
  })
  it('applies the client-level header to other resources', async () => {
    fetch.mockResolvedValue(
      response({
        object: 'list',
        data: [],
        has_more: false,
        total_count: 0,
        url: '/modules',
      })
    )
    await client.modules.list('org')
    expect(fetch.mock.calls[0]?.[1]?.headers).toMatchObject({
      'x-876-agent-session': 'default-session',
    })
  })
})
