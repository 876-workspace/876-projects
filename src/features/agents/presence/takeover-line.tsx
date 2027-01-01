import { ChevronRight } from '@/components/ui/icons'
import { AgentAvatar } from './agent-row'
import { rowStatus } from './row-status'
import type { PresenceExecution } from './types'

const MOST_LOGOS = 4

const whoOf = (execution: PresenceExecution) =>
  execution.modelName ?? execution.harnessName

/**
 * Who had this work before, oldest first, and why the last one stopped:
 * "Took over from GPT 6.2 Sol: out of quota". The same model again reads as
 * another try. Nothing for work with one attempt.
 */
export function TakeoverLine({
  execution,
  now,
}: {
  execution: PresenceExecution
  now: number
}) {
  const earlier = execution.earlierAttempts ?? []
  const previous = earlier.at(-1)
  if (!previous) return null
  const status = rowStatus({ ...previous, supersededBy: null }, now)
  const why = status.launchCause ?? status.face
  const sameAgent = whoOf(previous) === whoOf(execution)
  const text = sameAgent
    ? `Try ${earlier.length + 1}, after the last one stopped`
    : `Took over from ${whoOf(previous)}`
  const chain = [...earlier, execution].slice(-MOST_LOGOS)
  return (
    <div
      data-testid="takeover"
      className="text-fg-muted mt-1.5 flex min-w-0 items-center gap-2 text-xs leading-4"
    >
      {sameAgent ? null : (
        <span aria-hidden className="flex shrink-0 items-center gap-0.5">
          {chain.map((attempt, index) => (
            <span key={attempt.id} className="flex items-center gap-0.5">
              {index > 0 ? <ChevronRight className="size-3" /> : null}
              <span className={index < chain.length - 1 ? 'opacity-55' : ''}>
                <AgentAvatar execution={attempt} size="xs" />
              </span>
            </span>
          ))}
        </span>
      )}
      <span className="min-w-0 [overflow-wrap:anywhere]">
        {text}
        {why ? `: ${why}` : ''}
      </span>
    </div>
  )
}
