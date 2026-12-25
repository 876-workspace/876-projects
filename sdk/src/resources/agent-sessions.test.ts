import { beforeEach, describe, expect, it, vi } from 'vitest'
import { testCredential } from '../test-credential.js'
vi.mock('server-only', () => ({}))
import { createProjectsClient } from '../client.js'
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
  executionStatus: 'running',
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
    typeName: 'Implementer',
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
  const client = createProjectsClient({
    baseUrl: 'http://projects.test',
    credential: testCredential().credential,
    fetch,
    agentSessionId: 'default-session',
  })
  beforeEach(() => fetch.mockReset())
  describe('retrieveStatus', () => {
    const status = {
      object: 'agent_session_status',
      id: 'session',
      runId: 'run',
      parentId: null,
      projectId: 'project',
      briefId: null,
      nativeRef: 'native',
      identity: session.identity,
      state: 'active',
      executionStatus: 'running',
      processStatus: 'running',
      processAuthority: 'observed',
      runtime: {
        provider: 'local',
        authority: 'observed',
        accessMode: null,
        pid: 42,
      },
      outcome: null,
      endReason: null,
      stage: 'implementing',
      currentTask: 'Reading the plan',
      quotaWait: null,
      lastActivityAt: '2026-10-24T00:00:00Z',
      endedAt: null,
      revision: 'r1',
    }
    const lastRequest = () => fetch.mock.calls.at(-1)!

    it('asks for the state alone', async () => {
      fetch.mockResolvedValue(response(status))
      const result = await client.agentSessions.retrieveStatus('org', 'session')
      expect(result).toEqual({ data: status, error: null })
      const [url, init] = lastRequest()
      expect(String(url)).toBe(
        'http://projects.test/v1/organizations/org/delivery/agent-sessions/session?view=status'
      )
      expect(new Headers(init?.headers).has('if-none-match')).toBe(false)
    })

    it('answers with the known status when nothing changed', async () => {
      fetch.mockResolvedValue(response(status))
      const { data: known } = await client.agentSessions.retrieveStatus(
        'org',
        'session'
      )
      fetch.mockResolvedValue(new Response(null, { status: 304 }))
      const result = await client.agentSessions.retrieveStatus(
        'org',
        'session',
        { known: known! }
      )
      expect(new Headers(lastRequest()[1]?.headers).get('if-none-match')).toBe(
        '"r1"'
      )
      expect(result.data).toBe(known)
    })

    it('answers with the new status when it changed, and with the error when it failed', async () => {
      const known = { ...status } as never
      fetch.mockResolvedValue(
        response({ ...status, state: 'ended', revision: 'r2' })
      )
      const changed = await client.agentSessions.retrieveStatus(
        'org',
        'session',
        { known }
      )
      expect(changed.data).toMatchObject({ state: 'ended', revision: 'r2' })
      fetch.mockResolvedValue(
        new Response(
          JSON.stringify({
            data: null,
            error: { code: 'agent-sessions/not-found', message: 'Not found' },
          }),
          { status: 404, headers: { 'content-type': 'application/json' } }
        )
      )
      const failed = await client.agentSessions.retrieveStatus(
        'org',
        'session',
        { known }
      )
      expect(failed.data).toBeNull()
      expect(failed.error?.code).toBe('agent-sessions/not-found')
    })
  })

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
        runtimeSummary: {
          source: 'stream',
          observerHealth: 'healthy',
          openTurnStartedAt: '2026-10-24T00:00:00.000Z',
          currentTool: {
            name: 'Edit',
            category: 'editing',
            startedAt: '2026-10-24T00:01:00.000Z',
          },
          filesTouched: { count: 1, recent: ['src/app.ts'] },
          tokens: { in: 50, out: 20, cached: 5 },
          lastActivityAt: '2026-10-24T00:02:00.000Z',
          waiting: null,
          endClass: null,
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
      runtimeSummary: {
        source: 'stream',
        observerHealth: 'healthy',
        currentTool: { name: 'Edit', category: 'editing' },
        filesTouched: { count: 1, recent: ['src/app.ts'] },
        tokens: { in: 50, out: 20, cached: 5 },
      },
    })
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
    const switching = createProjectsClient({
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
        briefRevision: null,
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
  it('tolerates newer API session fields, evolved attempts, unknown enums, and longer workerBrief on start and lifecycle calls', async () => {
    const newerSession = {
      ...session,
      stage: 'triaging',
      progressStatus: 'streaming',
      processStatus: 'draining',
      processAuthority: 'delegated',
      endReason: { reason: 'policy-paused', detail: 'Waiting', extra: true },
      extraApiField: 'from-newer-api',
      attempts: [
        {
          issueId: 'issue',
          executionId: 'worker_1',
          number: 1,
          outcome: 'superseded',
          briefId: 'brf_1',
          briefRevision: 3,
        },
      ],
      milestones: [
        {
          kind: 'canary-verified',
          at: 100,
          source: { type: 'canary-check', id: 'chk_1', url: '/checks/chk_1' },
          metadata: { region: 'eu' },
        },
      ],
      runtimeSummary: {
        source: 'remote-agent',
        observerHealth: 'recovering',
        openTurnStartedAt: null,
        currentTool: null,
        filesTouched: { count: 0, recent: [] },
        tokens: null,
        lastActivityAt: null,
        waiting: {
          reason: 'rate-window',
          since: '2026-10-24T00:00:00Z',
          detail: null,
        },
        endClass: 'superseded',
        addedMetric: 42,
      },
      children: [
        {
          ...session,
          id: 'child_1',
          parentId: 'session',
          depth: 1,
          attempts: [
            {
              issueId: 'issue',
              executionId: 'child_1',
              number: 1,
              outcome: 'completed',
              briefId: 'brf_2',
              briefRevision: 1,
            },
          ],
        },
      ],
    }
    const longBrief = 'W'.repeat(750)
    fetch.mockResolvedValueOnce(
      response({
        session: newerSession,
        url: '/agents/session',
        workerBrief: longBrief,
        apiContractVersion: 99,
      })
    )
    const started = await client.agentSessions.start('org', {
      title: 'Orchestrate release',
      issueKey: 'PRJ-1',
    })
    expect(started.error).toBeNull()
    expect(started.data?.session.id).toBe('session')
    expect(started.data?.workerBrief).toBe(longBrief)
    expect(started.data?.session.attempts?.[0]).toMatchObject({
      executionId: 'worker_1',
      briefRevision: 3,
    })
    expect(started.data?.session.children?.[0]?.id).toBe('child_1')
    expect(
      (started.data?.session as unknown as Record<string, unknown>)
        .extraApiField
    ).toBe('from-newer-api')

    // Optional enrichment fields that change shape completely degrade instead of failing start.
    fetch.mockResolvedValueOnce(
      response({
        session: {
          ...session,
          runtimeSummary: { version: 2, summaryText: 'future shape' },
          milestones: [{ v2: true }],
        },
        url: '/agents/session',
      })
    )
    const degraded = await client.agentSessions.start('org', {
      title: 'Future projection',
    })
    expect(degraded.error).toBeNull()
    expect(degraded.data?.session.id).toBe('session')
    expect(degraded.data?.workerBrief).toBe('')

    // Corrupt payloads without core session identity still fail with projects/invalid-response.
    fetch.mockResolvedValueOnce(response({ url: '/agents' }))
    const broken = await client.agentSessions.start('org', { title: 'Broken' })
    expect(broken.data).toBeNull()
    expect(broken.error?.code).toBe('projects/invalid-response')
  })
  it('accepts expired access request status on both session reads and delegation access request reads', async () => {
    fetch.mockResolvedValueOnce(
      response({
        ...session,
        accessRequests: [
          {
            id: 'dlar_1',
            executionId: 'session',
            issueId: 'issue-2',
            capability: 'issue.read',
            reason: 'Needed context',
            status: 'expired',
          },
        ],
      })
    )
    const retrieved = await client.agentSessions.retrieve('org', 'session')
    expect(retrieved.error).toBeNull()
    expect(retrieved.data?.accessRequests).toEqual([
      expect.objectContaining({ id: 'dlar_1', status: 'expired' }),
    ])

    fetch.mockResolvedValueOnce(
      response({
        id: 'dlar_1',
        executionId: 'child',
        parentExecutionId: 'root',
        issueId: 'issue-2',
        capability: 'issue.read',
        access: 'read',
        reason: 'Needed context',
        status: 'expired',
        decisionReason: null,
        createdAt: 1700000000,
        decidedAt: 1700000500,
      })
    )
    const request = await client.delivery.delegation.getAccessRequest(
      'org',
      'dlar_1'
    )
    expect(request.error).toBeNull()
    expect(request.data).toMatchObject({
      id: 'dlar_1',
      status: 'expired',
      decidedAt: 1700000500,
    })
  })
  it('sends finding on claimOrCreate and parses created, claimed and not_recorded outcomes', async () => {
    const baseInput = {
      sessionId: 'agex_1',
      projectKey: 'PROJ',
      fingerprint: 'df1:0123456789ab',
      normalized: 'org/repo | apps/api | ts2345 | tsc',
      title: 'TS2345 in apps/api',
      finding: 'owned_defect' as const,
      evidence: 'tsc failed',
    }
    fetch.mockResolvedValueOnce(
      response({
        outcome: 'created',
        issue: { id: 'iss_1', identifier: 'PROJ-9' },
        claimId: 'iclm_1',
        line: 'created and claimed PROJ-9',
      })
    )
    const created = await client.agentSessions.claimOrCreate('org', baseInput)
    expect(created.error).toBeNull()
    expect(created.data).toEqual({
      outcome: 'created',
      issue: { id: 'iss_1', identifier: 'PROJ-9' },
      claimId: 'iclm_1',
      line: 'created and claimed PROJ-9',
    })
    expect(JSON.parse(fetch.mock.calls[0]![1]!.body as string)).toMatchObject({
      finding: 'owned_defect',
    })

    const operationalLine =
      'No Issue created: an operational failure is not a product defect. Record it in your Execution Report or as a blocker on your Run, and continue your work.'
    fetch.mockResolvedValueOnce(
      response({
        outcome: 'not_recorded',
        issue: null,
        claimId: null,
        line: operationalLine,
      })
    )
    const notRecorded = await client.agentSessions.claimOrCreate('org', {
      ...baseInput,
      finding: 'operational',
    })
    expect(notRecorded.error).toBeNull()
    expect(notRecorded.data).toEqual({
      outcome: 'not_recorded',
      issue: null,
      claimId: null,
      line: operationalLine,
    })
    expect(JSON.parse(fetch.mock.calls[1]![1]!.body as string)).toMatchObject({
      finding: 'operational',
    })

    fetch.mockResolvedValueOnce(
      response({
        outcome: 'created',
        issue: null,
        claimId: null,
        line: 'invalid created shape',
      })
    )
    const invalid = await client.agentSessions.claimOrCreate('org', baseInput)
    expect(invalid.data).toBeNull()
    expect(invalid.error?.code).toBe('projects/invalid-response')
  })
})
