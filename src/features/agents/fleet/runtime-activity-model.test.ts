import { describe, expect, it } from 'vitest'
import type { AgentSessionRuntime } from '@876/projects/contracts'
import {
  QUIET_AFTER_SECONDS,
  runtimeActivityView,
} from './runtime-activity-model'

const NOW = 1_800_000_000
const iso = (seconds: number) => new Date(seconds * 1000).toISOString()

function summary(
  overrides: Partial<AgentSessionRuntime> = {}
): AgentSessionRuntime {
  return {
    source: 'stream',
    observerHealth: 'healthy',
    openTurnStartedAt: iso(NOW - 30),
    currentTool: {
      name: 'Bash',
      category: 'running',
      startedAt: iso(NOW - 12),
    },
    filesTouched: { count: 3, recent: ['src/a.ts', 'src/b.ts'] },
    tokens: { in: 12_345, out: 4_100, cached: 900 },
    lastActivityAt: iso(NOW - 180),
    waiting: null,
    endClass: null,
    ...overrides,
  }
}

const live = (runtimeSummary?: AgentSessionRuntime) => ({
  runtimeSummary,
  state: 'live' as const,
  lastActivityAt: NOW - 20,
})

describe('runtimeActivityView', () => {
  it('shows nothing when the server sent no runtime summary', () => {
    expect(runtimeActivityView(live(undefined), NOW)).toBeNull()
  })

  it('reads the tool, files, tokens, last activity and source', () => {
    const view = runtimeActivityView(live(summary()), NOW)!
    expect(view.notObservable).toBe(false)
    expect(view.tool).toEqual({ text: 'Bash for 12s', category: 'running' })
    expect(view.files).toEqual({ count: 3, recent: ['src/a.ts', 'src/b.ts'] })
    expect(view.tokens).toBe('12k in · 4.1k out · 900 cached')
    expect(view.lastActivity).toEqual({ text: '3 minutes ago', amber: false })
    expect(view.source).toBe('Stream')
  })

  it('turns amber after five quiet minutes while the process lives, not after it ended', () => {
    const quiet = summary({
      lastActivityAt: iso(NOW - QUIET_AFTER_SECONDS - 1),
    })
    expect(runtimeActivityView(live(quiet), NOW)!.lastActivity!.amber).toBe(
      true
    )
    expect(
      runtimeActivityView(
        live(summary({ lastActivityAt: iso(NOW - QUIET_AFTER_SECONDS) })),
        NOW
      )!.lastActivity!.amber
    ).toBe(false)
    expect(
      runtimeActivityView({ ...live(quiet), state: 'ended' }, NOW)!
        .lastActivity!.amber
    ).toBe(false)
  })

  it('labels each waiting reason in plain words', () => {
    const label = (
      reason: NonNullable<AgentSessionRuntime['waiting']>['reason']
    ) =>
      runtimeActivityView(
        live(
          summary({ waiting: { reason, since: iso(NOW - 5), detail: null } })
        ),
        NOW
      )!.waiting!.label
    expect(label('host-busy')).toBe('Waiting for capacity')
    expect(label('quota')).toBe('Out of quota')
    expect(label('approval')).toBe('Waiting for approval')
    expect(label('input')).toBe('Waiting for you')
    expect(label('delegating')).toBe('Waiting for sub-agents')
  })

  it('says not observable, never idle, when the harness cannot be watched', () => {
    for (const runtime of [
      summary({ observerHealth: 'unsupported' }),
      summary({ source: 'none', observerHealth: null }),
    ]) {
      const view = runtimeActivityView(live(runtime), NOW)!
      expect(view).toMatchObject({
        notObservable: true,
        tool: null,
        lastActivity: null,
        tokens: null,
      })
    }
  })

  it('is observable through hooks when the plan or activity arrives by hook', () => {
    const silent = summary({ source: 'none', observerHealth: 'unsupported' })
    const withPlan = runtimeActivityView(
      {
        ...live(silent),
        todos: [{ title: 'Write tests', status: 'in_progress' }] as never,
      },
      NOW
    )!
    expect(withPlan.notObservable).toBe(false)
    expect(withPlan.source).toBe('Hooks')
    const withActivity = runtimeActivityView(
      {
        ...live(silent),
        activity: { text: 'Reading', kind: 'read', at: NOW - 5, title: null },
      },
      NOW
    )!
    expect(withActivity.notObservable).toBe(false)
  })

  it.each([
    ['blind', 'Telemetry blind'],
    ['degraded', 'Telemetry degraded'],
    ['lost', 'Telemetry lost'],
  ] as const)('shows %s observers as "%s"', (observerHealth, text) => {
    expect(
      runtimeActivityView(live(summary({ observerHealth })), NOW)!.telemetry
    ).toBe(text)
  })

  it('shows the end class only on ended sessions and drops the open tool', () => {
    const ended = {
      ...live(summary({ endClass: 'quota' })),
      state: 'ended' as const,
    }
    const view = runtimeActivityView(ended, NOW)!
    // The quota line says Out of quota; the activity does not repeat it.
    expect(view.end).toBeNull()
    expect(view.tool).toBeNull()
    expect(
      runtimeActivityView(
        { ...live(summary({ endClass: 'crash' })), state: 'ended' as const },
        NOW
      )!.end
    ).toBe('Crashed')
    expect(
      runtimeActivityView(live(summary({ endClass: 'ok' })), NOW)!.end
    ).toBeNull()
  })
})
