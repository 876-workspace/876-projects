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
        className="border-line text-fg-subtle flex size-5 items-center justify-center rounded-full border-2 border-dashed"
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

/**
 * A step on a continuous vertical connector. The connector runs from the
 * glyph to the next step and turns green once this step is done.
 */
export function PlanStepItem({
  status,
  last,
  children,
}: {
  status: PresenceTodoStatus
  last: boolean
  children: ReactNode
}) {
  return (
    <li
      data-status={status}
      className={cn(
        'grid min-w-0 grid-cols-[1.25rem_minmax(0,1fr)] gap-x-3',
        last ? '' : 'pb-5'
      )}
    >
      <span className="relative flex justify-center">
        <StepGlyph status={status} />
        {last ? null : (
          <span
            aria-hidden
            className={cn(
              'absolute start-1/2 top-6 -bottom-4 w-0.5 -translate-x-1/2 rounded-full',
              status === 'completed' ? 'bg-good/45' : 'bg-line'
            )}
          />
        )}
      </span>
      <div className="min-w-0">
        {children}
        <span className="sr-only"> ({stepStateText(status)})</span>
      </div>
    </li>
  )
}
