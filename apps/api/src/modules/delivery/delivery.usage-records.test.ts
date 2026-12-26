import { describe, expect, it } from 'vitest'
import { Prisma } from '../../db/generated/prisma/client.js'
import {
  mergeUsageRecord,
  ownerExecutionFor,
  type UsageRecordRow,
} from './delivery.usage-records.js'

const execution = (id: string, startedAt: number | null, createdAt = 0) => ({
  id,
  startedAt: startedAt === null ? null : BigInt(startedAt),
  createdAt: BigInt(createdAt),
})

describe('ownerExecutionFor', () => {
  const three = [
    execution('ex_c', 300),
    execution('ex_a', 100),
    execution('ex_b', null, 200),
  ]

  it.each([
    ['before the first start', 50, 'ex_a'],
    ['at a start', 200, 'ex_b'],
    ['between two starts', 299, 'ex_b'],
    ['after the last start', 900, 'ex_c'],
  ])('gives a request %s its execution', (_name, observedAt, owner) => {
    expect(ownerExecutionFor(three, BigInt(observedAt), 'ex_a')?.id).toBe(owner)
  })

  it('gives equal starts to the uploading execution, else to the smallest id', () => {
    const equal = [execution('ex_2', 100), execution('ex_1', 100)]
    expect(ownerExecutionFor(equal, 150n, 'ex_2')?.id).toBe('ex_2')
    expect(ownerExecutionFor(equal, 150n, 'ex_9')?.id).toBe('ex_1')
    expect(ownerExecutionFor(equal, 50n, 'ex_2')?.id).toBe('ex_2')
  })
})

function row(overrides: Partial<UsageRecordRow> = {}): UsageRecordRow {
  return {
    id: 'usgobs_1',
    tenantId: 't1',
    executionId: 'ex_1',
    runId: 'run_1',
    projectId: 'prj_1',
    accountId: null,
    harnessKey: 'claude-code',
    modelKey: 'claude-x',
    rawModel: 'claude-x',
    requestKey: 'claude:req_1',
    source: 'transcript',
    grain: 'request',
    nativeSessionId: 'session',
    nativeAgentId: null,
    querySource: 'main',
    funding: 'unknown',
    inputTokens: 100,
    cachedInputTokens: 80,
    cacheWrite5mTokens: 0,
    cacheWrite1hTokens: 10,
    outputTokens: 500,
    reasoningTokens: null,
    webSearchRequests: null,
    speed: null,
    harnessEstimate: null,
    billedCost: null,
    billedCurrency: null,
    scanId: null,
    observedAt: 1000n,
    createdAt: 1000n,
    updatedAt: 1000n,
    ...overrides,
  }
}

describe('mergeUsageRecord', () => {
  const telemetry = row({
    source: 'telemetry',
    rawModel: null,
    modelKey: null,
    outputTokens: 480,
    reasoningTokens: 40,
    cacheWrite1hTokens: null,
    harnessEstimate: new Prisma.Decimal('0.02'),
    observedAt: 990n,
  })

  it('keeps the larger known count and takes what the other source adds', () => {
    expect(mergeUsageRecord(row(), telemetry, false)).toEqual(
      row({
        reasoningTokens: 40,
        harnessEstimate: new Prisma.Decimal('0.02'),
        observedAt: 990n,
      })
    )
  })

  it('takes the counts of a re-read, also lower ones, and keeps what it does not know', () => {
    const stored = row({ reasoningTokens: 40 })
    const reading = row({ outputTokens: 450, inputTokens: 0 })
    expect(mergeUsageRecord(stored, reading, true)).toEqual(
      row({ outputTokens: 450, inputTokens: 0, reasoningTokens: 40 })
    )
  })

  it.each([false, true])(
    'takes the split of cache writes from the source that knows it (in a scan: %s)',
    (inScan) => {
      const split = row({ cacheWrite5mTokens: 0, cacheWrite1hTokens: 100 })
      const total = row({ cacheWrite5mTokens: 100, cacheWrite1hTokens: null })
      expect(mergeUsageRecord(split, total, inScan)).toEqual(split)
      expect(mergeUsageRecord(total, split, inScan)).toEqual(split)
    }
  )
})
