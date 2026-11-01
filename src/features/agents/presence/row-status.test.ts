import { describe, expect, it } from 'vitest'
import {
  countsSummary,
  groupRows,
  quietDisclosureLabel,
  rowStatus,
} from './row-status'
import type { PresenceExecution } from './types'

const NOW = 10_000
const exec = (patch: Partial<PresenceExecution> = {}): PresenceExecution => ({
  id: 'e1',
  parentId: 'root',
  depth: 1,
  report: null,
  startedAt: NOW - 3600,
  finishedAt: NOW - 100,
  lastActivityAt: NOW - 100,
  state: 'ended',
  live: false,
  harnessName: 'Codex',
  harnessIconKey: null,
  modelName: null,
  modelIconKey: null,
  title: 'Worker',
  todos: [],
  taskCounts: { total: 0, completed: 0, inProgress: 0 },
  role: null,
  outcome: null,
  reasoning: null,
  currentTask: null,
  ...patch,
})
const short = { startedAt: NOW - 90, finishedAt: NOW - 40 }

describe('rowStatus', () => {
  it.each([
    [
      'screenshot case: codex, 0-1 min, outcome null, no report',
      short,
      'quiet',
      'Stopped early',
    ],
    [
      'auto-ended stale row',
      {
        endReason: { reason: 'auto-ended', detail: null },
        outcome: 'cancelled',
      },
      'quiet',
      'Discontinued',
    ],
    [
      'auto-ended even with work',
      {
        endReason: { reason: 'auto-ended', detail: null },
        outcome: 'cancelled',
        taskCounts: { total: 2, completed: 1, inProgress: 0 },
      },
      'quiet',
      'Discontinued',
    ],
    [
      'completed with report',
      { outcome: 'completed', report: { title: 'r', status: 'final' } },
      'done',
      'Done',
    ],
    [
      'completed, real work, no report',
      { outcome: 'completed' },
      'done-no-report',
      'Done, no final report',
    ],
    [
      'completed, no work, no report',
      { outcome: 'completed', ...short },
      'quiet',
      'Stopped early',
    ],
    [
      'clean exit 0, no report, real work',
      {
        outcome: 'completed',
        endReason: { reason: 'exited-without-report', detail: null },
      },
      'done-no-report',
      'Done, no final report',
    ],
    [
      'clean exit 0, no report, no work',
      {
        ...short,
        outcome: 'completed',
        endReason: { reason: 'exited-without-report', detail: null },
      },
      'quiet',
      'Stopped early',
    ],
    [
      'handed off',
      { outcome: 'handed_off', report: { title: 'r', status: 'partial' } },
      'done',
      'Handed off',
    ],
    [
      'usage limit',
      { outcome: 'failed', endReason: { reason: 'usage-limit', detail: null } },
      'attention',
      'Stopped: usage limit reached',
    ],
    [
      'permission denied',
      {
        outcome: 'failed',
        endReason: { reason: 'permission-denied', detail: null },
      },
      'attention',
      'Stopped: permission denied',
    ],
    [
      'crashed',
      { outcome: 'failed', endReason: { reason: 'crashed', detail: null } },
      'attention',
      'Crashed',
    ],
    [
      'usage limit even when it did nothing',
      {
        ...short,
        outcome: 'failed',
        endReason: { reason: 'usage-limit', detail: null },
      },
      'attention',
      'Stopped: usage limit reached',
    ],
    [
      'replaced failure',
      {
        outcome: 'failed',
        endReason: { reason: 'crashed', detail: null },
        supersededBy: 'e2',
      },
      'superseded',
      'Replaced by a later attempt',
    ],
    ['old failed row with work', { outcome: 'failed' }, 'attention', 'Failed'],
    [
      'old failed row, nothing done',
      { ...short, outcome: 'failed' },
      'quiet',
      'Stopped early',
    ],
    ['canceled with work', { outcome: 'cancelled' }, 'quiet', 'Canceled'],
    [
      'old row: no outcome, final report',
      { report: { title: 'r', status: 'final' } },
      'done',
      'Done',
    ],
    [
      'old row: no outcome, long, no report',
      {},
      'done-no-report',
      'Ended, no final report',
    ],
    [
      'untitled work row with no report or tasks goes to quiet',
      { title: 'Untitled work' },
      'quiet',
      'Stopped early',
    ],
    [
      'untitled work auto-ended goes to quiet Discontinued',
      {
        title: 'Untitled work',
        endReason: { reason: 'auto-ended', detail: null },
        outcome: 'cancelled',
      },
      'quiet',
      'Discontinued',
    ],
  ] as const)('%s', (_n, patch, kind, label) => {
    const s = rowStatus(exec(patch as Partial<PresenceExecution>), NOW)
    expect(s.kind).toBe(kind)
    expect(s.label).toBe(label)
  })

  it('only done-no-report ever mentions a missing report', () => {
    for (const patch of [
      short,
      { endReason: { reason: 'auto-ended', detail: null } },
      { outcome: 'failed' },
    ])
      expect(
        rowStatus(exec(patch as Partial<PresenceExecution>), NOW).label
      ).not.toMatch(/report/i)
  })

  it('never says finished, and never tones quiet or superseded as bad', () => {
    for (const patch of [
      short,
      { endReason: { reason: 'auto-ended', detail: null } },
      { supersededBy: 'x', outcome: 'failed' },
    ]) {
      const s = rowStatus(exec(patch as Partial<PresenceExecution>), NOW)
      expect(s.label).not.toMatch(/finished/i)
      expect(s.tone).toBe('muted')
    }
  })

  it('shows working rows, stale when activity is old', () => {
    const live = exec({
      state: 'live',
      live: true,
      finishedAt: null,
      activity: { text: 'x', kind: 'edit', at: NOW - 10, title: null },
    })
    expect(rowStatus(live, NOW)).toMatchObject({
      kind: 'working',
      stale: false,
    })
    const stale = { ...live, activity: { ...live.activity!, at: NOW - 400 } }
    expect(rowStatus(stale, NOW).stale).toBe(true)
  })
})

describe('groupRows', () => {
  const rows = [
    exec({ id: 'q', ...short }),
    exec({
      id: 'd',
      outcome: 'completed',
      report: { title: 'r', status: 'final' },
    }),
    exec({
      id: 'a',
      outcome: 'failed',
      endReason: { reason: 'auth', detail: null },
    }),
    exec({ id: 'l', state: 'live', live: true, finishedAt: null }),
    exec({ id: 's', outcome: 'failed', supersededBy: 'a' }),
  ]
  it('groups once each and counts truthfully', () => {
    const g = groupRows(rows, NOW)
    expect(g.live.map((r) => r.id)).toEqual(['l'])
    expect(g.attention.map((r) => r.id)).toEqual(['a'])
    expect(g.done.map((r) => r.id)).toEqual(['d'])
    expect(g.quiet.map((r) => r.id)).toEqual(['q', 's'])
    expect(g.counts).toEqual({ live: 1, attention: 1, done: 1, quiet: 2 })
    expect(countsSummary(g.counts)).toBe(
      '1 agent running · 1 need attention · 1 done'
    )
  })
  it('omits empty counts', () => {
    expect(countsSummary({ live: 0, attention: 0, done: 2, quiet: 1 })).toBe(
      '2 done'
    )
    expect(countsSummary({ live: 3, attention: 0, done: 0, quiet: 0 })).toBe(
      '3 agents running'
    )
  })
  it('labels the quiet disclosure', () => {
    const g = groupRows(rows, NOW)
    expect(quietDisclosureLabel(g.quiet, g.statuses)).toBe(
      '2 earlier or stopped'
    )
    expect(quietDisclosureLabel([g.quiet[0]!], g.statuses)).toBe(
      '1 stopped early'
    )
    expect(quietDisclosureLabel([g.quiet[1]!], g.statuses)).toBe(
      '1 earlier attempt'
    )
  })
})
