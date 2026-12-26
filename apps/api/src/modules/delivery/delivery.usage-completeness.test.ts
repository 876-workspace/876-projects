import { describe, expect, it } from 'vitest'
import {
  completenessOf,
  groupCompleteness,
  type UsageState,
} from './delivery.usage-completeness.js'

const record = (overrides: Record<string, unknown> = {}) => ({
  requestKey: 'claude:req_1',
  source: 'transcript',
  grain: 'request',
  inputTokens: 100_000,
  outputTokens: 1_000,
  ...overrides,
})

const base = {
  records: [record()],
  finalRead: true,
  fileMissing: false,
  harnessTotalTokens: null,
  capturedTotalTokens: 101_000n,
}

describe('completenessOf', () => {
  it.each([
    ['nothing stored', { records: [] }, 'unavailable', []],
    ['a finished read', {}, 'complete', []],
    ['no finished read', { finalRead: false }, 'partial', ['running']],
    [
      'a record of the earlier reader',
      {
        finalRead: false,
        records: [record({ requestKey: 'legacy:history-scan:claude:s:m:r' })],
      },
      'partial',
      ['older-reader'],
    ],
    [
      'only a self-report',
      { finalRead: false, records: [record({ source: 'self-report' })] },
      'partial',
      ['self-reported'],
    ],
    [
      'a record without output',
      { records: [record(), record({ outputTokens: null })] },
      'partial',
      ['missing-counts'],
    ],
    // More than 1% and more than 1,000 tokens above 101,000.
    [
      'a tool total inside the tolerance',
      { harnessTotalTokens: 102_010n },
      'complete',
      [],
    ],
    [
      'a higher tool total',
      { harnessTotalTokens: 102_011n },
      'partial',
      ['tool-total-higher'],
    ],
    [
      'a small sum with a slightly higher tool total',
      { capturedTotalTokens: 100n, harnessTotalTokens: 1_100n },
      'complete',
      [],
    ],
    ['a missing file', { fileMissing: true }, 'partial', ['file-missing']],
    [
      'several reasons',
      { finalRead: false, records: [record({ inputTokens: null })] },
      'partial',
      ['running', 'missing-counts'],
    ],
  ] as const)('%s', (_name, overrides, completeness, incompleteReasons) => {
    expect(completenessOf({ ...base, ...overrides })).toEqual({
      completeness,
      incompleteReasons,
    })
  })
})

describe('groupCompleteness', () => {
  it('is complete only when every execution is', () => {
    const complete = {
      completeness: 'complete' as const,
      incompleteReasons: [],
      executions: 2,
    }
    expect(groupCompleteness([complete])).toMatchObject({
      completeness: 'complete',
      executions: 2,
      incompleteExecutions: 0,
    })
    expect(
      groupCompleteness([
        complete,
        {
          completeness: 'partial',
          incompleteReasons: ['running'],
          executions: 3,
        },
        { completeness: 'unavailable', incompleteReasons: [], executions: 1 },
      ])
    ).toEqual({
      completeness: 'partial',
      incompleteReasons: ['running'],
      executions: 6,
      incompleteExecutions: 4,
    })
  })
})
