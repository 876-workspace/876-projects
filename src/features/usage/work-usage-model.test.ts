import type {
  ExecutionUsageRead,
  SubscriptionShare,
} from '@876/projects/contracts'
import { describe, expect, it } from 'vitest'

import { usageFigures, usageSummaryOf } from './usage-figures-fixtures'
import {
  attemptLines,
  executionUsage,
  phaseLines,
  runLines,
  shareNote,
  shownFigures,
  stageLines,
  usageNote,
} from './work-usage-model'

const group = (key: string, inputTokens: number | null, label = key) => ({
  key,
  label,
  ...usageFigures({ inputTokens }),
})
const session = (
  id: string,
  parentExecutionId: string | null,
  createdAt: number,
  role = 'implementer'
) => ({ id, parentExecutionId, createdAt, role, status: 'completed' })

describe('the figures', () => {
  const paid = (overrides: Parameters<typeof usageFigures>[0]) =>
    shownFigures(usageFigures(overrides)).find(({ key }) => key === 'paid')

  it('names a payment by how it is known, and leaves out one that is not', () => {
    expect(paid({ cash: '0.4', cashState: 'billed' })?.label).toBe('Paid')
    expect(paid({ cash: '0.4', cashState: 'mixed' })?.label).toBe(
      'Paid (estimated)'
    )
    expect(paid({ cash: '0', cashState: 'none' })).toMatchObject({
      label: 'Paid',
      value: '0',
      tooltip: 'Covered by a subscription',
    })
    expect(paid({ cash: null, cashState: 'unknown' })).toBeUndefined()
    expect(paid({ cash: null, restricted: true })).toBeUndefined()
  })

  it('keeps a missing count or price missing', () => {
    const figures = usageFigures({ inputTokens: null, outputTokens: null })
    expect(shownFigures(figures).map(({ value }) => value)).toEqual([
      null,
      null,
    ])
  })
})

describe('the note', () => {
  it.each([
    [{}, null],
    [
      { completeness: 'unavailable' },
      'Usage is not available for this session.',
    ],
    [
      {
        completeness: 'partial',
        incompleteReasons: ['missing-counts', 'running'],
      },
      'So far. This session is still running.',
    ],
    [
      {
        completeness: 'partial',
        incompleteReasons: ['self-reported', 'tool-total-higher'],
      },
      'Incomplete: only reported by the agent, the tool reports a higher total.',
    ],
    [
      { completeness: 'partial', executions: 9, incompleteExecutions: 2 },
      'Incomplete: 2 of 9 sessions.',
    ],
    [
      {
        completeness: 'partial',
        executions: 9,
        incompleteExecutions: 2,
        unpricedRequests: 3,
      },
      'Incomplete: 2 of 9 sessions. 3 requests have no price and are not included.',
    ],
  ] satisfies [Parameters<typeof usageFigures>[0], string | null][])(
    '%j',
    (overrides, note) => expect(usageNote(usageFigures(overrides))).toBe(note)
  )
})

describe('the breakdown', () => {
  it('puts each session of a run below the one that started it', () => {
    const lines = runLines(
      usageSummaryOf('execution', [
        group('helper', 4, 'Look up the API'),
        group('second', 2, 'Second brief'),
        group('lead', 8),
        group('first', 1, 'First brief'),
        group('nested', 16, 'Deep helper'),
        group('elsewhere', 32, 'Not in the list'),
        group('idle', 0),
        {
          ...group('silent', null, 'No counts'),
          outputTokens: null,
        },
      ]),
      [
        session('lead', null, 1, 'orchestrator'),
        session('second', 'lead', 3),
        session('first', 'lead', 2),
        session('helper', 'first', 4),
        // Nothing was used here, so what it started moves up to the helper.
        session('idle', 'helper', 5),
        session('nested', 'idle', 6),
        session('silent', 'lead', 7),
      ]
    )
    expect(
      lines.map(({ label, depth, tokens }) => [label, depth, tokens])
    ).toEqual([
      ['Orchestrator', 0, 8],
      ['First brief', 1, 1],
      ['Look up the API', 2, 4],
      ['Deep helper', 3, 16],
      ['Second brief', 1, 2],
      ['No counts', 1, null],
      ['Not in the list', 0, 32],
    ])
  })

  it('survives sessions that are each other’s parent', () => {
    const lines = runLines(
      usageSummaryOf('execution', [group('a', 1), group('b', 2)]),
      [session('a', 'b', 1), session('b', 'a', 2)]
    )
    expect(lines.map(({ tokens }) => tokens)).toEqual([1, 2])
  })

  it('numbers the attempts at a Brief and gives their state', () => {
    const lines = attemptLines(
      usageSummaryOf('execution', [
        group('retry', 2),
        group('broken', 1),
        group('helper', 4, 'Look up the API'),
      ]),
      [
        { ...session('retry', null, 2), status: 'running' },
        { ...session('broken', null, 1), status: 'quota-exhausted' },
      ]
    )
    expect(lines.map(({ label, state }) => [label, state])).toEqual([
      ['Attempt 1', 'Quota exhausted'],
      ['Attempt 2', 'Running'],
      ['Look up the API', undefined],
    ])
  })

  it('orders the stages and the phases of a plan', () => {
    expect(
      stageLines(
        usageSummaryOf('stage', [
          group('failed', 1),
          group('review', 0),
          group('planning', 4),
        ])
      ).map(({ label }) => label)
    ).toEqual(['Planning', 'Failed attempts'])
    expect(
      phaseLines(
        usageSummaryOf('phase', [
          { ...group('none', 1), label: null },
          group('p2', 2),
          group('p1', 4),
        ]),
        [
          { id: 'p1', number: 1, title: 'Read' },
          { id: 'p2', number: 2, title: 'Show' },
        ]
      ).map(({ label, tokens }) => [label, tokens])
    ).toEqual([
      ['Phase 1 · Read', 4],
      ['Phase 2 · Show', 2],
      ['Outside a phase', 1],
    ])
  })

  it('shows a session alone, with what it started, and by agent', () => {
    const own = usageFigures({ inputTokens: 3 })
    const read = (overrides: Partial<ExecutionUsageRead>) =>
      executionUsage({
        executionId: 'agex_1',
        own,
        inclusive: own,
        agents: [{ agentId: null, requests: 1, figures: own }],
        continuationOf: null,
        subscriptionShare: null,
        ...overrides,
      }).lines.map(({ label, tokens }) => [label, tokens])
    expect(read({})).toEqual([['Own usage', 3]])
    expect(
      read({
        inclusive: usageFigures({ inputTokens: 7, executions: 2 }),
        agents: [
          {
            agentId: null,
            requests: 1,
            figures: usageFigures({ inputTokens: 1 }),
          },
          {
            agentId: 'a1',
            requests: 1,
            figures: usageFigures({ inputTokens: 2 }),
          },
        ],
      })
    ).toEqual([
      ['Own usage', 3],
      ['With sub-agents and child sessions', 7],
      ['Main thread', 1],
      ['Sub-agent 1', 2],
    ])
  })
})

it('words the part of a plan as an estimate', () => {
  const share: SubscriptionShare = {
    amount: '5.004',
    currency: 'USD',
    planName: 'Claude Max',
    accountApiValue: '800',
    accountApiValueCurrency: 'USD',
    accountIncompleteExecutions: 0,
  }
  expect(shareNote(share)).toEqual({
    text: 'About 5.00 USD of the Claude Max plan',
    tooltip:
      "This work's part of the usage captured for the account in this period, 800.00 USD at API prices. Missing usage makes this figure too high.",
  })
  expect(shareNote(null)).toBeNull()
})
