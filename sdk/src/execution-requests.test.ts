import { describe, expect, it } from 'vitest'
import {
  EXECUTION_EXIT_CLASSES,
  EXECUTION_REQUEST_REASONS,
  EXECUTION_REQUEST_STATES,
  claimExecutionRequestSchema,
  executionBoardSchema,
  finishExecutionRequestSchema,
  postExecutionRequestSchema,
  releaseQueueClaimSchema,
  releaseQueueEnqueueSchema,
  executionBoardReleaseQueuesSchema,
} from './execution-requests.js'

describe('execution request contracts', () => {
  it('names the states, reasons and exit classes the board shows', () => {
    expect(EXECUTION_REQUEST_STATES).toEqual([
      'requested',
      'queued',
      'blocked',
      'reserved',
      'starting',
      'running',
      'recovering',
      'completed',
      'failed',
      'cancelled',
      'expired',
    ])
    for (const code of [
      'MACHINE_AT_CAPACITY',
      'DEPENDENCY_PENDING',
      'ISSUE_CLAIMED',
      'SCOPE_CONFLICT',
      'OPERATION_LOCK_HELD',
      'ACCOUNT_AUTH_REQUIRED',
      'MACHINE_OFFLINE',
    ])
      expect(EXECUTION_REQUEST_REASONS).toContain(code)
    expect(EXECUTION_EXIT_CLASSES).toEqual([
      'completed',
      'failed',
      'cancelled',
      'quota',
      'auth',
      'oom',
      'external-kill',
      'machine-lost',
      'unknown',
    ])
  })

  it('refuses unknown fields and a machine with no slot', () => {
    const post = {
      key: 'exe_1',
      runId: 'r',
      parentExecutionId: 'o',
      briefId: 'b',
      machineId: 'm',
      memoryMb: 1500,
    }
    expect(postExecutionRequestSchema.parse(post)).toMatchObject({
      after: [],
      routes: [],
    })
    expect(() =>
      postExecutionRequestSchema.parse({ ...post, extra: 1 })
    ).toThrow()
    expect(() =>
      claimExecutionRequestSchema.parse({
        capacity: { maxWorkers: 0, availableMb: 1, pressure: 0 },
      })
    ).toThrow()
    expect(
      claimExecutionRequestSchema.parse({
        capacity: { workers: 3, maxWorkers: 3, availableMb: 1, pressure: 0 },
      }).capacity
    ).toMatchObject({ workers: 3, maxWorkers: 3 })
    expect(() =>
      finishExecutionRequestSchema.parse({ exitClass: 'quota-ish' })
    ).toThrow()
  })

  it('keeps the board JSON shape: owner, claims, generatedAt, capacity; no lease or process account paths', () => {
    const request = {
      id: 'i',
      key: 'k',
      state: 'queued',
      reasonCode: null,
      reasonDetail: null,
      machineId: 'm',
      orchestratorId: 'o',
      runId: 'r',
      issueId: 'iss',
      issueIdentifier: 'PROJ-1',
      memoryMb: 1500,
      accountRef: 'abcdef123456',
      ageSeconds: 3,
      expiresAt: null,
      leaseId: 'lease_secret',
      attemptNumber: 2,
      ownerUserId: 'usr_b',
      ownerName: 'Bob',
      harness: 'codex',
      model: 'gpt-6.2-sol',
      runtime: 'rex',
      blockRef: 'block:abcd-1234',
      executionId: 'agex_rex',
    }
    const board = executionBoardSchema.parse({
      generatedAt: '2026-12-04T00:00:00.000Z',
      claims: [
        {
          issueIdentifier: 'PROJ-1',
          executionId: 'o',
          ownerUserId: 'usr_b',
          ownerName: 'Bob',
          state: 'running',
          ageSeconds: 30,
          claimedAt: 1,
          expiresAt: null,
        },
      ],
      machines: [
        {
          machineId: 'm',
          label: 'hz-main',
          online: true,
          freeMemoryMb: 2048,
          memorySampledAt: 1,
          workerHeadroom: { workers: 1, maxWorkers: 3 },
          slotsFree: 2,
          acceptingWork: true,
          observedProcesses: [
            {
              pid: 4,
              harness: 'claude',
              cwd: null,
              memoryMb: 1,
              ageSeconds: 1,
              account: '/root/.claude',
              executionId: null,
              protected: false,
              protectedReason: null,
            },
          ],
          requests: [request],
        },
        {
          machineId: 'p',
          label: 'Private machine',
          private: true,
          runningCount: 1,
          online: true,
          requests: [],
        },
      ],
    })
    expect(Object.keys(board).sort()).toEqual([
      'claims',
      'generatedAt',
      'machines',
    ])
    expect(board.machines[0]).toMatchObject({
      memorySampledAt: 1,
      workerHeadroom: { workers: 1, maxWorkers: 3 },
      slotsFree: 2,
    })
    expect(board.claims?.[0]).toMatchObject({
      state: 'running',
      ageSeconds: 30,
    })
    expect(Object.keys(board.machines[0]!.requests[0]!).sort()).toEqual(
      [
        'accountRef',
        'ageSeconds',
        'expiresAt',
        'blockRef',
        'executionId',
        'harness',
        'id',
        'issueId',
        'issueIdentifier',
        'key',
        'machineId',
        'memoryMb',
        'model',
        'orchestratorId',
        'ownerName',
        'ownerUserId',
        'reasonCode',
        'reasonDetail',
        'runId',
        'runtime',
        'state',
      ].sort()
    )
    expect(board.machines[0]!.observedProcesses![0]).not.toHaveProperty(
      'account'
    )
    expect(board.machines[1]).toMatchObject({ private: true, runningCount: 1 })
  })

  it('parses execution boards with and without live orchestrators', () => {
    const withOrchestrators = executionBoardSchema.parse({
      machines: [
        {
          machineId: 'mch_1',
          label: 'hz-main',
          online: true,
          orchestrators: [
            {
              executionId: 'agex_orch',
              runId: 'run_1',
              issueId: 'iss_246',
              issueIdentifier: 'PROJ-246',
              harness: 'claude-code',
              title: 'Fleet board follow-up',
              runningWorkers: 2,
              ageSeconds: 45,
            },
          ],
          requests: [],
        },
      ],
    })
    expect(withOrchestrators.machines[0]!.orchestrators).toHaveLength(1)
    expect(
      withOrchestrators.machines[0]!.orchestrators![0]!.runningWorkers
    ).toBe(2)

    const withoutOrchestrators = executionBoardSchema.parse({
      machines: [
        { machineId: 'mch_2', label: 'foxy-boxy', online: false, requests: [] },
      ],
    })
    expect(withoutOrchestrators.machines[0]!.orchestrators).toBeUndefined()

    expect(() =>
      executionBoardSchema.parse({
        machines: [
          {
            machineId: 'mch_1',
            label: 'hz-main',
            online: true,
            orchestrators: [
              {
                executionId: 'agex_orch',
                runId: 'run_1',
                issueId: 'iss_246',
                issueIdentifier: 'PROJ-246',
                harness: null,
                title: null,
                runningWorkers: -1,
                ageSeconds: 0,
              },
            ],
            requests: [],
          },
        ],
      })
    ).toThrow()
  })
})

it('carries bounded queue inputs and redacted board outputs without exposing a fence', () => {
  const claim = { holderExecutionId: 'exe_1' }
  expect(releaseQueueClaimSchema.parse(claim)).toEqual({ ...claim, ttlSeconds: 90 })
  expect(releaseQueueClaimSchema.safeParse({ ...claim, machineId: 'caller-supplied' }).success).toBe(false)
  expect(releaseQueueEnqueueSchema.safeParse({ ...claim, fencingToken: '1', numbers: [-1, 2] }).success).toBe(false)
  expect(releaseQueueEnqueueSchema.safeParse({ ...claim, fencingToken: '1', numbers: Array(101).fill(1) }).success).toBe(false)
  const row = { repositoryId: 'repo', name: 'Projects', pendingNumbers: [2], morePending: false,
    owner: { machineId: null, executionId: null, expiresAt: 10 } }
  const board = executionBoardReleaseQueuesSchema.parse({
    moreReleaseQueues: false,
    releaseQueues: [{ ...row, owner: { ...row.owner, fencingToken: 'private-fence' } }],
  })
  expect(board).toEqual({ moreReleaseQueues: false, releaseQueues: [row] })
})
