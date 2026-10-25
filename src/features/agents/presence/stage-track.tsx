import { cn } from '@/lib/utils'
import type { PresenceStage } from './types'

const STEPS = ['Plan', 'Build', 'Verify', 'Review', 'Ship'] as const

/** Where each working stage sits on the track; waiting/blocked have no step. */
const STEP_OF: Partial<Record<PresenceStage, number>> = {
  planning: 0,
  implementing: 1,
  verifying: 2,
  reviewing: 3,
}

/**
 * Plan → Build → Verify → Review → Ship with the current step ringed. One
 * indicator replaces the old stage chip plus status pill. Renders nothing for
 * stages that are not a step (waiting, blocked): the card says those in words.
 */
export function StageTrack({
  stage,
  shipped = false,
}: {
  stage: PresenceStage | null
  shipped?: boolean
}) {
  const current = shipped ? STEPS.length : stage ? STEP_OF[stage] : undefined
  if (current === undefined) return null
  const label = STEPS[Math.min(current, STEPS.length - 1)]
  return (
    <ol
      data-testid="stage-track"
      aria-label={`Stage: ${shipped ? 'Shipped' : label}`}
      className="flex min-w-0 items-start"
    >
      {STEPS.map((step, index) => {
        const done = index < current
        const active = index === current
        return (
          <li
            key={step}
            aria-current={active ? 'step' : undefined}
            className={cn(
              'flex min-w-0 items-start',
              index < STEPS.length - 1 && 'flex-1'
            )}
          >
            <span className="flex w-11 shrink-0 flex-col items-center gap-1.5">
              <span
                aria-hidden
                className={cn(
                  'size-2.5 rounded-full transition-colors duration-300 motion-reduce:transition-none',
                  done && 'bg-good',
                  active && 'border-good shadow-[0_0_0_4px_color-mix(in_srgb,var(--projects-positive)_18%,transparent)] border-2',
                  !done && !active && 'border-line border-2'
                )}
              />
              <span
                className={cn(
                  'text-tiny leading-none',
                  active ? 'text-fg font-semibold' : 'text-fg-muted'
                )}
              >
                {step}
              </span>
            </span>
            {index < STEPS.length - 1 ? (
              <span
                aria-hidden
                className={cn(
                  'mt-1 h-0.5 min-w-2 flex-1 rounded-full',
                  done ? 'bg-good/70' : 'bg-line'
                )}
              />
            ) : null}
          </li>
        )
      })}
    </ol>
  )
}
