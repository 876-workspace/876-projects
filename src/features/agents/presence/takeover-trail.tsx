import { cn } from '@/lib/utils'
import { formatCompactRelativeTime } from '@/features/agents/polling/relative-time'
import { AgentAvatar, shownHarness } from './agent-row'
import { shortDuration } from './row-face'
import { rowStatus } from './row-status'
import type { PresenceExecution } from './types'

/** Earlier agents shown by name; the details list every one. */
const MOST_EARLIER = 3

const whoOf = (execution: PresenceExecution) =>
  execution.modelName ?? shownHarness(execution) ?? 'Agent'

/** "42m, out of quota": how long it had the work, and why it stopped. */
function endOf(attempt: PresenceExecution, now: number): string {
  const status = rowStatus({ ...attempt, supersededBy: null }, now)
  const why = status.launchCause ?? status.face
  if (status.launchFailed) return why ?? 'never started'
  const length = shortDuration(
    (attempt.finishedAt ?? attempt.lastActivityAt) - attempt.startedAt
  )
  return why ? `${length}, ${why}` : length
}

/**
 * Who had this work, in order, on one line from logo to logo: each earlier
 * agent with its time and why it stopped, then the one that has it now.
 * Nothing for work with one attempt.
 */
export function TakeoverTrail({
  execution,
  now,
}: {
  execution: PresenceExecution
  now: number
}) {
  const earlier = execution.earlierAttempts ?? []
  const previous = earlier.at(-1)
  if (!previous) return null
  const shown = earlier.slice(-MOST_EARLIER)
  const hidden = earlier.length - shown.length
  const since = formatCompactRelativeTime(execution.startedAt, now)
  const steps = [
    ...shown.map((attempt) => ({ attempt, text: endOf(attempt, now) })),
    {
      attempt: execution,
      text:
        whoOf(previous) === whoOf(execution)
          ? `tried again ${since}`
          : `took over ${since}`,
    },
  ]
  return (
    <ol
      data-testid="takeover"
      aria-label="Who had this work"
      className="mt-2.5 text-xs leading-4"
    >
      {hidden ? (
        <li className="text-fg-muted ps-7 pb-1.5">{hidden} earlier</li>
      ) : null}
      {steps.map(({ attempt, text }, index) => {
        const current = index === steps.length - 1
        return (
          <li
            key={attempt.id}
            className={cn('relative flex min-w-0 gap-2', !current && 'pb-2')}
          >
            {current ? null : (
              <span
                aria-hidden
                className="bg-line-strong absolute start-[9.5px] top-5 bottom-0 w-px"
              />
            )}
            <span
              aria-hidden
              className={cn('flex shrink-0', !current && 'opacity-60')}
            >
              <AgentAvatar execution={attempt} size="xs" />
            </span>
            <span className="text-fg-muted min-w-0 pt-0.5 [overflow-wrap:anywhere]">
              <span className={cn('font-medium', current && 'text-fg')}>
                {whoOf(attempt)}
              </span>{' '}
              <span suppressHydrationWarning>{text}</span>
            </span>
          </li>
        )
      })}
    </ol>
  )
}
