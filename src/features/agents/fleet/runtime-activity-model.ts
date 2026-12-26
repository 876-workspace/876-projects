import type { AgentSessionRuntime } from '@876/projects/contracts'
import type { EndClass } from '@876/projects/runtime/tap'
import { formatRelativeTime } from '@/features/agents/polling/relative-time'
import type { PresenceExecution } from '@/features/agents/presence/types'

/** A live process with no activity for this long reads amber. */
export const QUIET_AFTER_SECONDS = 300

export const SOURCE_LABELS: Record<AgentSessionRuntime['source'], string> = {
  stream: 'Stream',
  transcript: 'Transcript',
  hook: 'Hooks',
  process: 'Process',
  t3: 'T3',
  rex: 'Rex',
  none: 'None',
}

export const WAITING_LABELS: Record<
  NonNullable<AgentSessionRuntime['waiting']>['reason'],
  string
> = {
  'host-busy': 'Waiting for capacity',
  quota: 'Out of quota',
  approval: 'Waiting for approval',
  input: 'Waiting for you',
  delegating: 'Waiting for sub-agents',
}

export const END_CLASS_LABELS: Record<EndClass, string> = {
  ok: 'Finished',
  quota: 'Out of quota',
  auth: 'Signed out',
  oom: 'Out of memory',
  killed: 'Stopped',
  crash: 'Crashed',
}

const TELEMETRY_LABELS = {
  blind: 'Telemetry blind',
  degraded: 'Telemetry degraded',
  lost: 'Telemetry lost',
} as const

function seconds(iso: string | null | undefined): number | null {
  if (!iso) return null
  const ms = Date.parse(iso)
  return Number.isFinite(ms) ? Math.floor(ms / 1000) : null
}

function shortAge(elapsed: number): string {
  const value = Math.max(0, Math.floor(elapsed))
  if (value < 60) return `${value}s`
  if (value < 3600) return `${Math.floor(value / 60)}m`
  return `${Math.floor(value / 3600)}h`
}

function compact(count: number): string {
  if (count < 1000) return String(count)
  if (count < 1_000_000)
    return `${(count / 1000).toFixed(count < 10_000 ? 1 : 0)}k`
  return `${(count / 1_000_000).toFixed(1)}M`
}

export type RuntimeActivityView = {
  /** Set when the harness cannot be watched: nothing else is claimed about it. */
  notObservable: boolean
  /** `Telemetry blind`, `Telemetry degraded` or `Telemetry lost`. */
  telemetry: string | null
  tool: { text: string; category: string | null } | null
  files: { count: number; recent: string[] } | null
  tokens: string | null
  lastActivity: { text: string; amber: boolean } | null
  waiting: { label: string; detail: string | null } | null
  end: string | null
  source: string | null
}

/** What the live row says about what the agent is doing, from `AgentSession.runtimeSummary` only. */
export function runtimeActivityView(
  execution: Pick<
    PresenceExecution,
    'runtimeSummary' | 'state' | 'lastActivityAt'
  > &
    Partial<Pick<PresenceExecution, 'todos' | 'activity'>>,
  now: number
): RuntimeActivityView | null {
  const runtime = execution.runtimeSummary
  if (!runtime) return null
  const ended = execution.state === 'ended'
  // Hook-synced harnesses have no runtime stream, yet their plan and activity
  // arrive: they are watched, through hooks.
  const hookSynced =
    (execution.todos?.length ?? 0) > 0 || Boolean(execution.activity)
  const blind =
    (runtime.observerHealth === 'unsupported' || runtime.source === 'none') &&
    !hookSynced
  const health = runtime.observerHealth
  const telemetry =
    health === 'blind' || health === 'degraded' || health === 'lost'
      ? TELEMETRY_LABELS[health]
      : null
  // Out of quota is said once, by the quota line beside this activity.
  const end =
    runtime.endClass && runtime.endClass !== 'quota'
      ? END_CLASS_LABELS[runtime.endClass]
      : null
  if (blind)
    return {
      notObservable: true,
      telemetry: null,
      tool: null,
      files: null,
      tokens: null,
      lastActivity: null,
      waiting: null,
      end,
      source: null,
    }
  const toolStart = seconds(runtime.currentTool?.startedAt)
  const last = seconds(runtime.lastActivityAt) ?? execution.lastActivityAt
  const waiting = runtime.waiting
  return {
    notObservable: false,
    telemetry,
    tool:
      runtime.currentTool && !ended
        ? {
            text: `${runtime.currentTool.name}${
              toolStart === null ? '' : ` for ${shortAge(now - toolStart)}`
            }`,
            category: runtime.currentTool.category,
          }
        : null,
    files:
      runtime.filesTouched.count !== null && runtime.filesTouched.count > 0
        ? {
            count: runtime.filesTouched.count,
            recent: runtime.filesTouched.recent,
          }
        : null,
    tokens: runtime.tokens
      ? `${compact(runtime.tokens.in)} in · ${compact(runtime.tokens.out)} out${
          runtime.tokens.cached > 0
            ? ` · ${compact(runtime.tokens.cached)} cached`
            : ''
        }`
      : null,
    lastActivity: {
      text: formatRelativeTime(last, now),
      amber: !ended && now - last > QUIET_AFTER_SECONDS,
    },
    waiting:
      waiting && !ended
        ? { label: WAITING_LABELS[waiting.reason], detail: waiting.detail }
        : null,
    end: ended ? end : null,
    source:
      SOURCE_LABELS[
        runtime.source === 'none' && hookSynced ? 'hook' : runtime.source
      ],
  }
}
