import { describe, expect, it } from 'vitest'
import {
  countsSummary,
  groupRows,
  launchFailureCause,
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
      'Done',
    ],
    [
      'completed, real work, no report',
      { outcome: 'completed' },
      'done-no-report',
      'Done',
    ],
    ['completed, no work', { outcome: 'completed', ...short }, 'quiet', 'Done'],
    [
      'handed off',
      { outcome: 'handed_off', report: { title: 'r', status: 'partial' } },
      'done',
      'Stopped',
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
      'Stopped',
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
      'Done',
    ],
    ['old row: no outcome, long, no report', {}, 'done-no-report', 'Stopped'],
    [
      'untitled row goes to quiet',
      { title: 'Untitled work', outcome: 'completed' },
      'quiet',
      'Done',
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

  it('only ever yields the five status words', () => {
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
      { state: 'live', live: true, finishedAt: null, queued: true },
      {
        state: 'live',
        live: true,
        finishedAt: null,
        stage: 'waiting',
      },
    ])
      badges.add(
        rowStatus(exec(patch as Partial<PresenceExecution>), NOW).label
      )
    expect([...badges].sort()).toEqual([
      'Done',
      'Queued',
      'Stopped',
      'Waiting on you',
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
    expect(
      rowStatus({ ...live, live: false, state: 'inactive' }, NOW)
    ).toMatchObject({ kind: 'attention', label: 'Inactive' })
  })
})

describe('groupRows order', () => {
  const live = (id: string, startedAt: number, lastActivityAt: number) =>
    exec({
      id,
      state: 'live',
      live: true,
      finishedAt: null,
      startedAt,
      lastActivityAt,
    })
  it('keeps live rows in start order when activity order flips', () => {
    const a = live('a', 100, 9_000)
    const b = live('b', 200, 9_500)
    const first = groupRows([b, a], NOW).live.map((r) => r.id)
    const flipped = groupRows(
      [live('a', 100, 9_900), live('b', 200, 9_600)],
      NOW
    ).live.map((r) => r.id)
    expect(first).toEqual(['a', 'b'])
    expect(flipped).toEqual(['a', 'b'])
  })
  it('breaks start ties by id', () => {
    const g = groupRows([live('z', 100, 1), live('m', 100, 2)], NOW)
    expect(g.live.map((r) => r.id)).toEqual(['m', 'z'])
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

describe('face reasons (PROJ-214)', () => {
  const work = { taskCounts: { total: 2, completed: 1, inProgress: 0 } }
  it.each([
    ['usage-limit', 'out of quota'],
    ['crashed', 'crashed'],
    ['oom', 'oom-killed'],
    ['permission-denied', 'crashed'],
    ['exited-without-report', 'crashed'],
    ['lost', 'lost'],
    ['canceled', 'cancelled'],
    ['max-runtime', 'cancelled'],
    ['timed-out', 'cancelled'],
    ['auth', 'never started'],
    ['startup-timeout', 'never started'],
    ['no-work', 'never started'],
  ] as const)('%s reads as "%s"', (reason, face) => {
    const s = rowStatus(
      exec({ outcome: 'failed', ...work, endReason: { reason, detail: 'x' } }),
      NOW
    )
    expect(s.label).toBe('Stopped')
    expect(s.face).toBe(face)
  })

  it.each([
    ['quota', 'out of quota'],
    ['crash', 'crashed'],
    ['oom', 'oom-killed'],
    ['killed', 'cancelled'],
  ] as const)(
    'with no stored reason, end class %s reads as "%s"',
    (endClass, face) => {
      const s = rowStatus(
        exec({
          outcome: 'failed',
          ...work,
          runtimeSummary: { endClass } as never,
        }),
        NOW
      )
      expect(s.label).toBe('Stopped')
      expect(s.face).toBe(face)
    }
  )

  it('a stored end reason wins over the end class', () => {
    const s = rowStatus(
      exec({
        outcome: 'failed',
        ...work,
        endReason: { reason: 'lost', detail: null },
        runtimeSummary: { endClass: 'quota' } as never,
      }),
      NOW
    )
    expect(s.face).toBe('lost')
  })

  const withEndFace = (endFace: unknown) =>
    ({ metadata: { endFace } }) as unknown as PresenceExecution['runtime']

  it("the daemon's classified end face wins over the derived reason", () => {
    const s = rowStatus(
      exec({
        outcome: 'failed',
        ...work,
        endReason: { reason: 'crashed', detail: 'model not found' },
        runtime: withEndFace({ reason: 'never started', resetsAt: null }),
      }),
      NOW
    )
    expect(s).toMatchObject({ label: 'Stopped', face: 'never started' })
  })

  it('an unknown stored end face is ignored, and taken over is kept', () => {
    expect(
      rowStatus(
        exec({
          outcome: 'failed',
          ...work,
          endReason: { reason: 'usage-limit', detail: null },
          runtime: withEndFace({ reason: "You've hit your usage limit" }),
        }),
        NOW
      ).face
    ).toBe('out of quota')
    expect(
      rowStatus(
        exec({
          outcome: 'failed',
          supersededBy: 'e2',
          runtime: withEndFace({ reason: 'crashed', resetsAt: null }),
        }),
        NOW
      ).face
    ).toBe('taken over')
  })

  it('a stored end face never puts a reason on a Done row', () => {
    expect(
      rowStatus(
        exec({
          outcome: 'completed',
          report: { title: 'r', status: 'final' },
          runtime: withEndFace({ reason: 'crashed', resetsAt: null }),
        }),
        NOW
      ).face
    ).toBeNull()
  })

  it('a replaced or handed-off worker was taken over', () => {
    for (const patch of [
      { outcome: 'failed', supersededBy: 'e2' },
      { outcome: 'handed_off' },
    ])
      expect(
        rowStatus(exec(patch as Partial<PresenceExecution>), NOW)
      ).toMatchObject({ label: 'Stopped', face: 'taken over' })
  })

  it('a worker that did nothing never started; done and working rows have no reason', () => {
    expect(rowStatus(exec({ outcome: 'failed', ...short }), NOW).face).toBe(
      'never started'
    )
    expect(
      rowStatus(
        exec({ outcome: 'completed', report: { title: 'r', status: 'final' } }),
        NOW
      ).face
    ).toBeNull()
    expect(
      rowStatus(
        exec({
          state: 'live',
          live: true,
          finishedAt: null,
          lastActivityAt: NOW - 5,
        }),
        NOW
      ).face
    ).toBeNull()
  })

  it('a live worker stuck on quota or approval is waiting on you', () => {
    const live = {
      state: 'live',
      live: true,
      finishedAt: null,
      lastActivityAt: NOW - 5,
    } as const
    const waiting = (reason: string) =>
      rowStatus(
        exec({
          ...live,
          runtimeSummary: { waiting: { reason, detail: null } } as never,
        }),
        NOW
      )
    expect(waiting('quota')).toMatchObject({
      kind: 'working',
      label: 'Waiting on you',
      face: 'out of quota',
    })
    expect(waiting('approval')).toMatchObject({
      label: 'Waiting on you',
      face: null,
    })
    expect(waiting('host-busy').label).toBe('Working')
  })
})

describe('launch failure from the daemon face', () => {
  it('classes a model-unavailable end as a launch failure, whatever the elapsed time', () => {
    const execution = {
      id: 'm',
      parentId: 'lead',
      depth: 1,
      startedAt: 0,
      finishedAt: 600,
      lastActivityAt: 600,
      state: 'ended' as const,
      live: false,
      harnessName: 'Codex',
      harnessIconKey: null,
      modelName: 'GPT 6.2 Terra',
      modelIconKey: null,
      title: 'Record a navigation timing baseline',
      todos: [{ id: 't', title: 'Seeded', status: 'pending' as const }],
      taskCounts: { total: 1, completed: 0, inProgress: 0 },
      role: 'implementer',
      reasoning: null,
      currentTask: null,
      outcome: 'failed' as const,
      endReason: { reason: 'crashed' as const, detail: 'model not supported' },
      runtime: {
        provider: 'codex',
        authority: 'projects',
        accessMode: null,
        metadata: {
          endFace: { reason: 'never started', resetsAt: null, cause: 'model' },
        },
      },
    }
    const status = rowStatus(execution, 700)
    expect(status).toMatchObject({
      kind: 'quiet',
      tone: 'muted',
      face: 'never started',
      launchFailed: true,
      launchCause: 'model not available',
      reason: 'Never started: model not available.',
    })
    expect(launchFailureCause(execution, 'crashed')).toBe('model not available')
    // Real work still wins over the face.
    expect(
      rowStatus({ ...execution, changedPathCount: 3 }, 700).launchFailed
    ).toBe(false)
    // A worker that moved a todo on before the model error stopped partway.
    const partway = {
      ...execution,
      finishedAt: 1500,
      todos: [{ id: 't', title: 'Seeded', status: 'in-progress' as const }],
      taskCounts: { total: 6, completed: 0, inProgress: 1 },
    }
    expect(rowStatus(partway, 1600).launchFailed).toBe(false)
  })
})
