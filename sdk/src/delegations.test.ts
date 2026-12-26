import { describe, expect, it, vi } from 'vitest'
import { testCredential } from './test-credential.js'
import { createProjectsClient } from './client.js'
import {
  createDelegationInputSchema,
  delegationStatusSchema,
  toDelegationStatus,
} from './delegations.js'

describe('toDelegationStatus', () => {
  it('maps a newly queued delegation with a pending runtime binding', () => {
    const status = toDelegationStatus(
      {
        id: 'exec_child_1',
        runId: 'run_1',
        briefId: 'brief_1',
        status: 'queued',
        harnessKey: 'codex',
        rawModelIdentifier: 'gpt-5.4',
        accepted: false,
      },
      {
        authority: 'projects',
        provider: '876-daemon',
        runtimeStatus: 'pending',
        harness: 'codex',
        model: 'gpt-5.4',
        metadata: { requestedAccount: 'second' },
      },
      [],
      []
    )

    expect(delegationStatusSchema.parse(status)).toEqual({
      taskId: 'exec_child_1',
      executionId: 'exec_child_1',
      briefId: 'brief_1',
      runId: 'run_1',
      status: 'queued',
      workState: 'none',
      requestedAccount: 'second',
      harness: 'codex',
      model: 'gpt-5.4',
      accepted: false,
      hasPendingQuestion: false,
    })
  })

  it('maps starting and running workers and reflects pending access requests as waiting', () => {
    const starting = toDelegationStatus(
      {
        id: 'exec_starting',
        runId: 'run_1',
        briefId: 'brief_1',
        status: 'queued',
      },
      {
        authority: 'projects',
        provider: '876-daemon',
        runtimeStatus: 'starting',
        harness: 'claude-code',
        model: 'claude-sonnet-4-6',
      },
      [],
      []
    )
    expect(starting.status).toBe('starting')
    expect(starting.workState).toBe('working')
    expect(starting.hasPendingQuestion).toBe(false)

    const waiting = toDelegationStatus(
      {
        id: 'exec_waiting',
        runId: 'run_1',
        briefId: 'brief_1',
        status: 'running',
      },
      {
        authority: 'projects',
        provider: '876-daemon',
        runtimeStatus: 'running',
        harness: 'claude-code',
      },
      [],
      [
        {
          id: 'req_1',
          status: 'pending',
          issueId: 'iss_1',
          capability: 'issue.read',
          reason: 'Need the Issue',
        },
      ]
    )
    expect(waiting.status).toBe('running')
    expect(waiting.workState).toBe('waiting')
    expect(waiting.hasPendingQuestion).toBe(true)
    expect(waiting.pendingQuestions).toEqual([
      {
        requestId: 'req_1',
        capability: 'issue.read',
        issueId: 'iss_1',
        reason: 'Need the Issue',
        answer:
          'access_request.grant requestId=req_1 approve=true (or approve=false to deny)',
      },
    ])
  })

  it('maps completed, partial, failed, and synthetic recovery reports with terminal metadata', () => {
    const completed = toDelegationStatus(
      {
        id: 'exec_done',
        runId: 'run_1',
        briefId: 'brief_1',
        status: 'completed',
        accepted: true,
        acceptedAt: 1700000100n,
        finishedAt: 1700000050n,
      },
      {
        authority: 'projects',
        provider: '876-daemon',
        runtimeStatus: 'exited',
      },
      [
        {
          id: 'rep_partial',
          status: 'partial',
          result: 'partial',
          summary: 'Halfway there',
          sequence: 1,
        },
        {
          id: 'rep_final',
          status: 'final',
          result: 'completed',
          summary: 'Finished the migration.',
          sequence: 2,
        },
      ],
      []
    )

    expect(completed).toMatchObject({
      taskId: 'exec_done',
      executionId: 'exec_done',
      status: 'completed',
      workState: 'done',
      summary: 'Finished the migration.',
      reportId: 'rep_final',
      reportStatus: 'final',
      isSyntheticReport: false,
      accepted: true,
      latestTerminalStatus: 'completed',
      latestTerminalAt: new Date(1700000050 * 1000).toISOString(),
      hasPendingQuestion: false,
    })

    const partial = toDelegationStatus(
      {
        id: 'exec_partial',
        runId: 'run_1',
        briefId: 'brief_1',
        status: 'completed',
        sessionOutcome: 'handed_off',
        finishedAt: 1700000060,
      },
      {
        authority: 'projects',
        provider: '876-daemon',
        runtimeStatus: 'exited',
      },
      [
        {
          id: 'rep_handoff',
          status: 'final',
          result: 'partial',
          summary: 'Completed schema; routes remain.',
          sequence: 1,
        },
      ],
      []
    )
    expect(partial.status).toBe('partial')
    expect(partial.workState).toBe('done')
    expect(partial.reportStatus).toBe('final')
    expect(partial.isSyntheticReport).toBe(false)

    const syntheticLost = toDelegationStatus(
      {
        id: 'exec_lost',
        runId: 'run_1',
        briefId: 'brief_1',
        status: 'failed',
        finishedAt: 1700000090n,
        terminationReason: 'lost: No process heartbeat for 10 minutes.',
      },
      {
        authority: 'projects',
        provider: '876-daemon',
        runtimeStatus: 'lost',
        runtimeUpdatedAt: 1700000090n,
      },
      [
        {
          id: 'rep_recovery',
          status: 'partial',
          result: 'failed',
          kind: 'recovery',
          sourceRef: 'server:recovery:exec_lost',
          summary: 'No process heartbeat for 10 minutes.',
          sequence: 1,
        },
      ],
      []
    )
    expect(syntheticLost).toMatchObject({
      status: 'lost',
      workState: 'done',
      reportId: 'rep_recovery',
      reportStatus: 'partial',
      isSyntheticReport: true,
      latestTerminalStatus: 'lost',
      latestTerminalReason: 'lost: No process heartbeat for 10 minutes.',
    })
  })

  it('maps startup_failed and cancelled bindings', () => {
    const startupFailed = toDelegationStatus(
      {
        id: 'exec_sf',
        runId: 'run_1',
        briefId: 'brief_1',
        status: 'failed',
        terminationReason: 'Quota exhausted before first event.',
      },
      {
        authority: 'projects',
        provider: '876-daemon',
        runtimeStatus: 'startup_failed',
        runtimeUpdatedAt: 1700000120n,
      },
      [],
      []
    )
    expect(startupFailed.status).toBe('startup_failed')
    expect(startupFailed.workState).toBe('done')
    expect(startupFailed.latestTerminalStatus).toBe('startup_failed')
    expect(startupFailed.latestTerminalReason).toBe(
      'Quota exhausted before first event.'
    )

    const cancelled = toDelegationStatus(
      {
        id: 'exec_cancel',
        runId: 'run_1',
        briefId: 'brief_1',
        status: 'canceled',
        finishedAt: 1700000150n,
        terminationReason: 'Stopped by parent.',
      },
      {
        authority: 'projects',
        provider: '876-daemon',
        runtimeStatus: 'cancelled',
      },
      [],
      []
    )
    expect(cancelled.status).toBe('cancelled')
    expect(cancelled.workState).toBe('done')
    expect(cancelled.latestTerminalStatus).toBe('cancelled')
  })

  it('extracts goal from runtime binding metadata', () => {
    const withGoal = toDelegationStatus(
      {
        id: 'exec_codex',
        runId: 'run_1',
        briefId: 'brief_1',
        status: 'completed',
      },
      {
        authority: 'projects',
        provider: '876-daemon',
        runtimeStatus: 'exited',
        harness: 'codex',
        metadata: { goal: 'created' },
      },
      [],
      []
    )
    expect(withGoal.goal).toBe('created')
  })
})

describe('createDelegationInputSchema', () => {
  it('requires either task or briefId', () => {
    expect(
      createDelegationInputSchema.safeParse({
        parentExecutionId: 'exec_parent',
      }).success
    ).toBe(false)

    expect(
      createDelegationInputSchema.safeParse({
        parentExecutionId: 'exec_parent',
        task: 'Implement the delegations endpoint.',
        role: 'implementer',
      }).success
    ).toBe(true)

    expect(
      createDelegationInputSchema.safeParse({
        parentExecutionId: 'exec_parent',
        briefId: 'brief_123',
        continuationNote: 'Finish the tests.',
        allowOpenDecisions: true,
      }).success
    ).toBe(true)

    expect(
      createDelegationInputSchema.safeParse({
        parentExecutionId: 'exec_parent',
        briefId: 'brief_123',
        allowOpenDecisions: 'yes',
      }).success
    ).toBe(false)
  })
})

describe('client.delivery.delegations', () => {
  it('calls POST /delivery/delegations and GET /delivery/executions/:id/delegations', async () => {
    const fetchMock = vi.fn<typeof fetch>()
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          data: {
            taskId: 'exec_1',
            executionId: 'exec_1',
            briefId: 'brief_1',
            runId: 'run_1',
            status: 'queued',
            workState: 'none',
            hasPendingQuestion: false,
          },
          error: null,
        }),
        { status: 201, headers: { 'content-type': 'application/json' } }
      )
    )
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          data: {
            object: 'list',
            data: [
              {
                taskId: 'exec_1',
                executionId: 'exec_1',
                briefId: 'brief_1',
                runId: 'run_1',
                status: 'queued',
                workState: 'none',
                hasPendingQuestion: false,
              },
            ],
            has_more: false,
            total_count: 1,
            url: '/v1/organizations/org_1/delivery/executions/exec_parent/delegations',
          },
          error: null,
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      )
    )

    const client = createProjectsClient({
      baseUrl: 'https://projects.example.test',
      credential: testCredential().credential,
      fetch: fetchMock,
    })

    const created = await client.delivery.delegations.create('org_1', {
      parentExecutionId: 'exec_parent',
      task: 'Write unit tests.',
      clientRequestId: 'req-1',
    })
    expect(created.error).toBeNull()
    expect(created.data?.taskId).toBe('exec_1')

    const listed = await client.delivery.delegations.list(
      'org_1',
      'exec_parent',
      { taskId: 'exec_1' }
    )
    expect(listed.error).toBeNull()
    expect(listed.data?.data).toHaveLength(1)
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      'https://projects.example.test/v1/organizations/org_1/delivery/delegations',
      expect.objectContaining({ method: 'POST' })
    )
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      'https://projects.example.test/v1/organizations/org_1/delivery/executions/exec_parent/delegations?taskId=exec_1',
      expect.objectContaining({ method: 'GET' })
    )
  })

  it('retries a busy database under one clientRequestId, so one worker starts', async () => {
    const ids: string[] = []
    const fetchMock = vi.fn(async (_url: unknown, init?: RequestInit) => {
      ids.push(JSON.parse(String(init?.body)).clientRequestId)
      const code =
        ids.length === 1 ? 'projects/database-busy' : 'projects/forbidden'
      return new Response(
        JSON.stringify({ data: null, error: { code, message: code } }),
        { status: ids.length === 1 ? 503 : 403 }
      )
    })
    const client = createProjectsClient({
      baseUrl: 'https://projects.example.test',
      credential: testCredential().credential,
      fetch: fetchMock as typeof fetch,
    })

    const created = await client.delivery.delegations.create('org_1', {
      parentExecutionId: 'exec_parent',
      task: 'Write unit tests.',
    })

    expect(created.error?.code).toBe('projects/forbidden')
    expect(ids).toHaveLength(2)
    expect(ids[0]).toBeTruthy()
    expect(ids[1]).toBe(ids[0])
  })
})
