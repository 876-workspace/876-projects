import { cn } from '@/lib/utils'
import type { RunStep } from '@876/projects/contracts'

export function StageTrack({ steps }: { steps: RunStep[] }) {
  if (!steps.length) return null
  const ordered = [...steps].sort((a, b) => a.position - b.position)
  return (
    <ol
      data-testid="stage-track"
      aria-label="Run phases"
      className="flex min-w-0 items-start"
    >
      {ordered.map((step, index) => {
        const done = step.status === 'completed'
        const active = step.status === 'running'
        return (
          <li
            key={step.id}
            aria-current={active ? 'step' : undefined}
            className={cn(
              'flex min-w-0 items-start',
              index < ordered.length - 1 && 'flex-1'
            )}
          >
            <span className="flex min-w-11 flex-col items-center gap-1.5">
              <span
                aria-hidden
                className={cn(
                  'size-2.5 rounded-full transition-colors duration-300 motion-reduce:transition-none',
                  done && 'bg-good',
                  active &&
                    'border-good border-2 shadow-[0_0_0_4px_color-mix(in_srgb,var(--projects-positive)_18%,transparent)]',
                  !done && !active && 'border-line border-2'
                )}
              />
              <span
                className={cn(
                  'text-tiny leading-none',
                  active ? 'text-fg font-semibold' : 'text-fg-muted'
                )}
              >
                {step.title}
              </span>
              <span className="sr-only">{step.status}</span>
            </span>
            {index < ordered.length - 1 ? (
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
