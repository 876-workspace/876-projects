import type { AgentSessionTask } from '@876/projects/contracts'
import { cn } from '@/lib/utils'

const STATUS_LABEL: Record<AgentSessionTask['status'], string> = {
  pending: 'Not started',
  in_progress: 'In progress',
  done: 'Done',
  skipped: 'Skipped',
}

function Marker({ status }: { status: AgentSessionTask['status'] }) {
  return (
    <span
      aria-hidden
      className={cn(
        'relative z-10 flex size-5 shrink-0 items-center justify-center rounded-full border-2',
        status === 'done' && 'border-good bg-good text-card',
        status === 'in_progress' && 'border-info bg-card',
        status === 'pending' && 'border-line bg-card',
        status === 'skipped' && 'border-line bg-filled'
      )}
    >
      {status === 'done' ? (
        <svg viewBox="0 0 12 12" className="size-3" fill="none">
          <path
            d="M2.5 6.2 5 8.5l4.5-5"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      ) : status === 'in_progress' ? (
        <span className="bg-info size-2 rounded-full motion-safe:animate-pulse" />
      ) : null}
    </span>
  )
}

/** The session's plan as a trail: each step with where it stands, the current one marked. */
export function AgentTrail({
  tasks,
  activity,
}: {
  tasks: readonly AgentSessionTask[]
  activity?: string | null
}) {
  const steps = [...tasks].sort((a, b) => a.position - b.position)
  const done = steps.filter((step) => step.status === 'done').length
  if (steps.length === 0)
    return (
      <p className="text-fg-muted text-sm">
        {activity || 'No plan tasks reported.'}
      </p>
    )
  return (
    <section aria-label="Plan progress" className="space-y-2">
      <p className="text-fg-muted text-xs tabular-nums">
        {done} of {steps.length} done
      </p>
      <ol data-testid="agent-trail" className="space-y-0">
        {steps.map((step, index) => (
          <li
            key={step.id}
            aria-current={step.status === 'in_progress' ? 'step' : undefined}
            className="relative flex min-w-0 items-start gap-3 pb-3 last:pb-0"
          >
            {index < steps.length - 1 ? (
              <span
                aria-hidden
                className={cn(
                  'absolute top-5 bottom-0 left-[9px] w-0.5',
                  step.status === 'done' ? 'bg-good' : 'bg-line'
                )}
              />
            ) : null}
            <Marker status={step.status} />
            <div className="min-w-0">
              <p
                className={cn(
                  'text-sm break-words',
                  step.status === 'in_progress'
                    ? 'text-fg font-medium'
                    : step.status === 'done'
                      ? 'text-fg-muted'
                      : 'text-fg'
                )}
              >
                {step.title}
              </p>
              <p className="text-fg-muted text-xs">
                {STATUS_LABEL[step.status]}
              </p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  )
}
