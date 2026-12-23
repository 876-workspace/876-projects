import type { WorkHandoffItemStatus } from '@876/projects/contracts'
import { cn } from '@/lib/utils'

const MARK_TONE: Record<WorkHandoffItemStatus, string> = {
  waiting: 'text-fg-muted',
  working: 'text-info',
  blocked: 'text-bad',
  finished: 'text-good',
  released: 'text-fg-muted',
}

/** One phase as a shape: each state differs without its colour. */
export function HandoffStepMark({ status }: { status: WorkHandoffItemStatus }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 12 12"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      className={cn('size-3 shrink-0', MARK_TONE[status])}
    >
      <circle
        cx={6}
        cy={6}
        r={5}
        fill={status === 'finished' ? 'currentColor' : 'none'}
        strokeDasharray={status === 'released' ? '2 2' : undefined}
      />
      {status === 'working' ? (
        <path d="M6 1a5 5 0 0 0 0 10Z" fill="currentColor" stroke="none" />
      ) : null}
      {status === 'blocked' ? <path d="M3.5 6h5" /> : null}
    </svg>
  )
}
