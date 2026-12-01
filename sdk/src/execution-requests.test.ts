import { describe, expect, it } from 'vitest'
import {
  EXECUTION_EXIT_CLASSES,
  EXECUTION_REQUEST_REASONS,
  EXECUTION_REQUEST_STATES,
  claimExecutionRequestSchema,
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
})
