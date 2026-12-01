import type { ReactNode } from 'react'
import { CheckIcon, Minus } from '@/components/ui/icons'
import { cn } from '@/lib/utils'
import type { PresenceTodoStatus } from './types'

/** State words for assistive tech only; the glyph carries the state visually. */
const STEP_STATE_TEXT: Record<PresenceTodoStatus, string> = {
  pending: 'Not started',
  'in-progress': 'In progress',
  completed: 'Completed',
  skipped: 'Skipped',
}

export function stepStateText(status: PresenceTodoStatus): string {
  return STEP_STATE_TEXT[status]
}

/**
 * One status glyph: done is a filled check, the active step an animated ring
 * in the live colour, upcoming a quiet hollow ring.
 */
export function StepGlyph({ status }: { status: PresenceTodoStatus }) {
  if (status === 'completed')
    return (
      <span
        aria-hidden
        className="bg-good text-card flex size-5 items-center justify-center rounded-full"
      >
        <CheckIcon className="size-3 stroke-[3]" />
      </span>
    )
  if (status === 'in-progress')
    return (
      <span aria-hidden className="relative flex size-5">
        <span className="live-delivery-ping" />
        <span className="border-good bg-card relative flex size-5 items-center justify-center rounded-full border-2">
          <span className="bg-good live-delivery-breathe size-1.5 rounded-full" />
        </span>
      </span>
    )
  if (status === 'skipped')
    return (
      <span
        aria-hidden
        className="border-line text-fg-muted flex size-5 items-center justify-center rounded-full border-2 border-dashed"
      >
        <Minus className="size-3" />
      </span>
    )
  return (
    <span
      aria-hidden
      className="border-line block size-5 rounded-full border-2"
    />
  )
}

export type PlanSubstep = { id: string; title: string; current: boolean }

/** Present-tense verb for an activity kind, shown beside the active step. */
const ACTIVITY_VERB: Record<string, string> = {
  reading: 'Reading',
  editing: 'Writing',
  running: 'Running',
  searching: 'Searching',
  delegating: 'Delegating',
  waiting: 'Waiting',
  thinking: 'Thinking',
}
export const activityVerb = (kind: string | null | undefined) =>
  (kind && ACTIVITY_VERB[kind]) || null

/**
 * A step on a continuous vertical connector. The connector runs from the
 * glyph to the next step and turns green once this step is done. While a
 * worker is live on the step, a short dash travels down it toward the
 * substeps, and the live verb shimmers on the right.
 */
export function PlanStepItem({
  status,
  last,
  children,
  duration,
  verb,
  substeps,
  needsYou,
  working = false,
  idle = false,
}: {
  status: PresenceTodoStatus
  last: boolean
  children: ReactNode
  /** Muted time taken, for done steps when known. */
  duration?: string | null
  /** Live verb for the active step. */
  verb?: string | null
  /** Compact substeps; only passed for the active step. */
  substeps?: PlanSubstep[]
  /** A real pending access request or approval is waiting on a person. */
  needsYou?: boolean
  /** A linked worker is live on this step. */
  working?: boolean
  /** Marked in progress, but every linked worker has ended: not active. */
  idle?: boolean
}) {
  const shown: PresenceTodoStatus =
    idle && status === 'in-progress' ? 'pending' : status
  return (
    <li
      data-status={shown}
      data-needs-you={needsYou || undefined}
      className={cn(
        'grid min-w-0 grid-cols-[1.25rem_minmax(0,1fr)] gap-x-3',
        last ? '' : 'pb-5'
      )}
    >
      <span className="relative flex justify-center">
        {needsYou ? (
          <span
            aria-hidden
            className="border-info bg-card block size-5 rounded-full border-2"
          />
        ) : (
          <StepGlyph status={shown} />
        )}
        {last ? null : (
          <span
            aria-hidden
            className={cn(
              'absolute start-1/2 top-6 -bottom-4 w-0.5 -translate-x-1/2 overflow-hidden rounded-full',
              status === 'completed' ? 'bg-good/45' : 'bg-line'
            )}
          >
            {shown === 'in-progress' && working ? (
              <span className="agent-dash" />
            ) : null}
          </span>
        )}
      </span>
      <div className="min-w-0">
        <div className="flex min-w-0 items-start gap-2">
          <div className="min-w-0 flex-1">{children}</div>
          {needsYou ? (
            <span className="bg-warn-soft text-fg text-caption shrink-0 rounded-full px-2 py-0.5">
              Needs you
            </span>
          ) : shown === 'in-progress' && verb ? (
            <span
              data-testid="step-verb"
              className={cn(
                'text-fg-muted shrink-0 text-xs',
                working && 'agent-shimmer'
              )}
            >
              {verb}
            </span>
          ) : status === 'completed' && duration ? (
            <span
              data-testid="step-duration"
              className="text-fg-muted shrink-0 text-xs tabular-nums"
            >
              {duration}
            </span>
          ) : null}
        </div>
        {substeps?.length ? (
          <ul
            aria-label="Current substeps"
            className="mt-2 space-y-1 ps-0.5"
          >
            {substeps.map((sub) => (
              <li
                key={sub.id}
                aria-current={sub.current ? 'step' : undefined}
                className="flex min-w-0 items-center gap-2 text-xs"
              >
                <span
                  aria-hidden
                  className={cn(
                    'size-1.5 shrink-0 rounded-full',
                    sub.current
                      ? 'bg-good live-delivery-breathe'
                      : 'bg-fg-muted'
                  )}
                />
                <span
                  className={cn(
                    'min-w-0 truncate',
                    sub.current ? 'text-fg' : 'text-fg-muted'
                  )}
                >
                  {sub.title}
                </span>
              </li>
            ))}
          </ul>
        ) : null}
        <span className="sr-only">
          {' '}
          ({idle && status === 'in-progress' ? 'No worker running' : stepStateText(status)})
        </span>
      </div>
    </li>
  )
}
