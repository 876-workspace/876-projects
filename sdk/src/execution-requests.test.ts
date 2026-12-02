import { describe, expect, it } from 'vitest'
import {
  EXECUTION_EXIT_CLASSES,
  EXECUTION_REQUEST_REASONS,
  EXECUTION_REQUEST_STATES,
  claimExecutionRequestSchema,
  executionBoardSchema,
  finishExecutionRequestSchema,
  postExecutionRequestSchema,
} from './execution-requests.js'

describe('execution request contracts', () => {
  it('names the states, reasons and exit classes the board shows', () => {
    expect(EXECUTION_REQUEST_STATES).toEqual([
      'requested', 'queued', 'blocked', 'reserved', 'starting', 'running',
      'recovering', 'completed', 'failed', 'cancelled', 'expired',
    ])
    for (const code of [
      'MACHINE_AT_CAPACITY', 'MEMORY_PRESSURE', 'INSUFFICIENT_MEMORY',
      'DEPENDENCY_PENDING', 'ISSUE_CLAIMED', 'SCOPE_CONFLICT',
      'OPERATION_LOCK_HELD', 'ACCOUNT_AUTH_REQUIRED', 'MACHINE_OFFLINE',
    ])
      expect(EXECUTION_REQUEST_REASONS).toContain(code)
    expect(EXECUTION_EXIT_CLASSES).toEqual([
      'completed', 'failed', 'cancelled', 'quota', 'auth', 'oom',
      'external-kill', 'machine-lost', 'unknown',
    ])
  })

  it('refuses unknown fields and a machine with no slot', () => {
    const post = {
      key: 'exe_1', runId: 'r', parentExecutionId: 'o', briefId: 'b',
      machineId: 'm', memoryMb: 1500,
    }
    expect(postExecutionRequestSchema.parse(post)).toMatchObject({ after: [], routes: [] })
    expect(() => postExecutionRequestSchema.parse({ ...post, extra: 1 })).toThrow()
    expect(() =>
      claimExecutionRequestSchema.parse({
        capacity: { maxWorkers: 0, availableMb: 1, pressure: 0 },
      })
    ).toThrow()
    expect(() => finishExecutionRequestSchema.parse({ exitClass: 'quota-ish' })).toThrow()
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
    expect(withOrchestrators.machines[0]!.orchestrators![0]!.runningWorkers).toBe(2)

    const withoutOrchestrators = executionBoardSchema.parse({
      machines: [{ machineId: 'mch_2', label: 'foxy-boxy', online: false, requests: [] }],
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
