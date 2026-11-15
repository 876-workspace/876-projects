import type { AgentSession } from '@876/projects/contracts'
import { FleetBadge, type FleetTone } from '@/features/fleet/fleet-badge'
import { toPresenceExecution } from '@/features/agents/presence/adapter'
import { STATE_LABELS } from '@/features/agents/presence/execution-list'
import { END_CLASS_LABELS } from './runtime-activity-model'

const OUTCOME_LABELS = {
  completed: 'Completed',
  failed: 'Failed',
  cancelled: 'Cancelled',
  handed_off: 'Handed off',
} as const

function flatten(
  sessions: readonly AgentSession[],
  depth = 0
): { session: AgentSession; depth: number }[] {
  return sessions.flatMap((session) => [
    { session, depth },
    ...flatten(session.children ?? [], depth + 1),
  ])
}

/** The sub-agents a session started: who, on what model, doing what, and how each ended. */
export function AgentCrew({
  session,
  now,
}: {
  session: AgentSession
  now: number
}) {
  const crew = flatten(session.children ?? [])
  if (crew.length === 0) return null
  return (
    <section aria-label="Sub-agents" className="space-y-2">
      <h3 className="text-fg-muted text-xs font-medium">
        Sub-agents ({crew.length})
      </h3>
      <ul className="divide-line divide-y" data-testid="agent-crew">
        {crew.map(({ session: child, depth }) => {
          const execution = toPresenceExecution(child, now, depth)
          const ended = execution.state === 'ended'
          const end = ended
            ? child.runtimeSummary?.endClass
              ? END_CLASS_LABELS[child.runtimeSummary.endClass]
              : child.outcome
                ? OUTCOME_LABELS[child.outcome]
                : null
            : null
          const tone: FleetTone = ended
            ? child.outcome === 'failed'
              ? 'bad'
              : 'neutral'
            : execution.live
              ? 'good'
              : 'neutral'
          return (
            <li
              key={child.id}
              data-testid="crew-member"
              style={{ paddingInlineStart: `${Math.min(depth, 3) * 16}px` }}
              className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 py-2"
            >
              <span className="text-fg min-w-0 flex-1 truncate text-sm">
                {execution.title}
              </span>
              <FleetBadge
                tone={tone}
                live={execution.live}
                dot={!execution.live}
              >
                {STATE_LABELS[execution.state]}
              </FleetBadge>
              {end ? <FleetBadge tone={tone}>{end}</FleetBadge> : null}
              <p className="text-fg-muted w-full text-xs break-words">
                {[
                  child.identity.role,
                  execution.modelName,
                  execution.harnessName,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
