import { AlertCircle, CheckCircle } from '@/components/ui/icons'
import { cn } from '@/lib/utils'
import type { RowStatus } from './row-status'

/** Spinning arc for working rows; a static arc under reduced motion. */
export function SpinnerArc({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 16 16"
      className={cn('size-4 shrink-0', className)}
    >
      <circle
        cx="8"
        cy="8"
        r="6"
        fill="none"
        strokeWidth="2"
        className="stroke-line"
      />
      <path
        d="M8 2a6 6 0 0 1 6 6"
        fill="none"
        strokeWidth="2"
        strokeLinecap="round"
        className="agent-spinner-arc stroke-good"
      />
    </svg>
  )
}

/** Status mark. The label always travels with it, so shape and text carry meaning. */
export function StatusIcon({ status }: { status: RowStatus }) {
  if (status.kind === 'working')
    return status.stale ? (
      <span
        aria-hidden
        className="border-fg-subtle size-3.5 shrink-0 rounded-full border-2"
      />
    ) : (
      <SpinnerArc />
    )
  if (status.kind === 'attention')
    return <AlertCircle aria-hidden className="text-bad size-4 shrink-0" />
  if (status.kind === 'done')
    return <CheckCircle aria-hidden className="text-good size-4 shrink-0" />
  if (status.kind === 'done-no-report')
    return <CheckCircle aria-hidden className="text-fg-subtle size-4 shrink-0" />
  return (
    <span
      aria-hidden
      className="border-fg-subtle size-3 shrink-0 rounded-full border"
    />
  )
}
