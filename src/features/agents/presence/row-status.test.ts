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
  it('reads a queued worker as Queued and groups it apart', () => {
    const queued = exec({
      state: 'inactive',
      finishedAt: null,
      queued: true,
      title: 'Untitled work',
    })
    expect(rowStatus(queued, NOW)).toMatchObject({
      kind: 'queued',
      label: 'Queued',
    })
    const g = groupRows([queued], NOW)
    expect(g.queued).toEqual([queued])
    expect(countsSummary(g.counts)).toBe('1 queued')
  })
  it.each([
    ['short, no outcome', short, 'quiet', 'Stopped'],
    [
      'auto-ended stale row',
      {
        endReason: { reason: 'auto-ended', detail: null },
        outcome: 'cancelled',
      },
      'quiet',
      'Stopped',
    ],
    [
      'auto-ended even with work',
      {
        endReason: { reason: 'auto-ended', detail: null },
        outcome: 'cancelled',
        taskCounts: { total: 2, completed: 1, inProgress: 0 },
      },
      'quiet',
      'Stopped',
    ],
    [
      'completed with report',
      { outcome: 'completed', report: { title: 'r', status: 'final' } },
      'done',
      'Completed',
    ],
    [
      'completed, real work, no report',
      { outcome: 'completed' },
      'done-no-report',
      'Completed',
    ],
    [
      'completed, no work',
      { outcome: 'completed', ...short },
      'quiet',
      'Completed',
    ],
    [
      'handed off',
      { outcome: 'handed_off', report: { title: 'r', status: 'partial' } },
      'done',
      'Taken over',
    ],
    [
      'usage limit after real work',
      {
        outcome: 'failed',
        taskCounts: { total: 2, completed: 1, inProgress: 0 },
        endReason: { reason: 'usage-limit', detail: null },
      },
      'attention',
      'Stopped',
    ],
    [
      'crashed after real work',
      {
        outcome: 'failed',
        taskCounts: { total: 2, completed: 1, inProgress: 0 },
        endReason: { reason: 'crashed', detail: null },
      },
      'attention',
      'Stopped',
    ],
    [
      'replaced failure',
      {
        outcome: 'failed',
        endReason: { reason: 'crashed', detail: null },
        supersededBy: 'e2',
      },
      'superseded',
      'Taken over',
    ],
    [
      'old failed row with work',
      {
        outcome: 'failed',
        taskCounts: { total: 1, completed: 1, inProgress: 0 },
      },
      'attention',
      'Stopped',
    ],
    ['canceled with work', { outcome: 'cancelled' }, 'quiet', 'Stopped'],
    [
      'old row: no outcome, final report',
      { report: { title: 'r', status: 'final' } },
      'done',
      'Completed',
    ],
    ['old row: no outcome, long, no report', {}, 'done-no-report', 'Stopped'],
    [
      'untitled row goes to quiet',
      { title: 'Untitled work', outcome: 'completed' },
      'quiet',
      'Completed',
    ],
    [
      'untitled live worker keeps its card',
      {
        title: 'Untitled work',
        outcome: null,
        finishedAt: null,
        state: 'live',
        live: true,
        lastActivityAt: NOW - 5,
      },
      'working',
      'Working',
    ],
  ] as const)('%s', (_n, patch, kind, label) => {
    const s = rowStatus(exec(patch as Partial<PresenceExecution>), NOW)
    expect(s.kind).toBe(kind)
    expect(s.label).toBe(label)
  })

  it('only ever yields the four badges', () => {
    const badges = new Set<string>()
    for (const patch of [
      short,
      {},
      { outcome: 'completed' },
      { outcome: 'handed_off' },
      { outcome: 'failed' },
      { outcome: 'cancelled' },
      { supersededBy: 'x', outcome: 'failed' },
      { state: 'live', live: true, finishedAt: null },
      { outcome: 'failed', endReason: { reason: 'usage-limit', detail: null } },
      {
        outcome: 'failed',
        endReason: { reason: 'permission-denied', detail: null },
      },
      { endReason: { reason: 'exited-without-report', detail: null } },
    ])
      badges.add(
        rowStatus(exec(patch as Partial<PresenceExecution>), NOW).label
      )
    expect([...badges].sort()).toEqual([
      'Completed',
      'Stopped',
      'Taken over',
      'Working',
    ])
  })

  it('explains a stop with a short reason and what to do', () => {
    const s = rowStatus(
      exec({
        outcome: 'failed',
        taskCounts: { total: 2, completed: 1, inProgress: 0 },
        endReason: { reason: 'permission-denied', detail: null },
      }),
      NOW
    )
    expect(s.label).toBe('Stopped')
    expect(s.reason).toBe('Permission denied.')
    expect(s.hint).toBeTruthy()
  })

  it.each([
    [
      'usage limit at start',
      { endReason: { reason: 'usage-limit', detail: null } },
    ],
    [
      'startup timeout',
      { endReason: { reason: 'startup-timeout', detail: null } },
    ],
    ['quick failure', short],
  ] as const)('failed launch with nothing recorded: %s', (_n, patch) => {
    const s = rowStatus(
      exec({ outcome: 'failed', ...patch } as Partial<PresenceExecution>),
      NOW
    )
    expect(s).toMatchObject({
      kind: 'quiet',
      label: 'Stopped',
      launchFailed: true,
    })
  })

  it('does not hide a failure that left changed paths', () => {
    const s = rowStatus(
      exec({
        outcome: 'failed',
        changedPathCount: 2,
        endReason: { reason: 'usage-limit', detail: null },
      }),
      NOW
    )
    expect(s).toMatchObject({ kind: 'attention', launchFailed: false })
  })

  it('never shows report-status or pending wording', () => {
    for (const patch of [
      short,
      {},
      { outcome: 'failed' },
      { outcome: 'completed' },
    ]) {
      const s = rowStatus(exec(patch as Partial<PresenceExecution>), NOW)
      expect(s.label).not.toMatch(/report|pending|progress/i)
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
      changedPathCount: 1,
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
    expect(g.counts).toEqual({
      live: 1,
      queued: 0,
      attention: 1,
      done: 1,
      quiet: 2,
    })
    expect(countsSummary(g.counts)).toBe(
      '1 running · 1 need attention · 1 done'
    )
  })
  it('omits empty counts', () => {
    expect(
      countsSummary({ live: 0, queued: 0, attention: 0, done: 2, quiet: 1 })
    ).toBe('2 done')
    expect(
      countsSummary({ live: 3, queued: 1, attention: 0, done: 0, quiet: 0 })
    ).toBe('3 running · 1 queued')
  })
  it('labels the quiet disclosure', () => {
    const g = groupRows(rows, NOW)
    expect(quietDisclosureLabel(g.quiet, g.statuses)).toBe(
      '1 launch failed · 1 earlier attempt'
    )
    expect(quietDisclosureLabel([g.quiet[0]!], g.statuses)).toBe(
      '1 launch failed'
    )
    expect(quietDisclosureLabel([g.quiet[1]!], g.statuses)).toBe(
      '1 earlier attempt'
    )
  })
  it('counts several failed launches on one line', () => {
    const g = groupRows(
      [exec({ id: 'x', ...short }), exec({ id: 'y', ...short })],
      NOW
    )
    expect(quietDisclosureLabel(g.quiet, g.statuses)).toBe('2 launches failed')
  })
})
