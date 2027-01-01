'use client'

import { useState, type ReactNode } from 'react'
import { AlertCircle, CheckIcon, ChevronRightIcon } from '@/components/ui/icons'
import { cn } from '@/lib/utils'

export type TimelineState =
  'completed' | 'current' | 'upcoming' | 'blocked' | 'stopped'

/** State words for assistive tech; the icon carries the state visually. */
const STATE_TEXT: Record<TimelineState, string> = {
  completed: 'Completed',
  current: 'In progress',
  upcoming: 'Not started',
  blocked: 'Blocked',
  stopped: 'Stopped',
}

export type TimelineItem = {
  id: string
  state: TimelineState
  title: ReactNode
  /** Short line under the current title: the latest checkpoint or activity. */
  summary?: ReactNode
  /** Why a blocked or stopped item is not moving. Shown with the state word. */
  reason?: ReactNode
  /** Right-aligned quiet text, such as a live verb or a duration. */
  trailing?: ReactNode
  /** Rows under the title: workers, links, substeps. */
  children?: ReactNode
  /** A person is needed on this item. */
  needsYou?: boolean
  /** Stays in view although it is completed and before the first open item. */
  keepVisible?: boolean
  /** Extra data attributes for tests and styling hooks. */
  dataAttributes?: Record<`data-${string}`, string | number | undefined>
}

/**
 * One icon per state. Only the current icon moves, and only when the visitor
 * has not asked for reduced motion; blocked and stopped stay static.
 */
export function TimelineIcon({
  state,
  needsYou = false,
}: {
  state: TimelineState
  needsYou?: boolean
}) {
  if (needsYou)
    return (
      <span
        aria-hidden
        className="border-info bg-card block size-5 rounded-full border-2"
      />
    )
  if (state === 'completed')
    return (
      <span
        aria-hidden
        className="bg-good text-card flex size-5 items-center justify-center rounded-full"
      >
        <CheckIcon className="size-3 stroke-[3]" />
      </span>
    )
  if (state === 'current')
    return (
      <svg
        aria-hidden
        viewBox="0 0 20 20"
        className="text-info animate-ring motion-reduce:animate-ring-fade size-5"
      >
        <circle
          cx="10"
          cy="10"
          r="7.5"
          fill="none"
          strokeWidth="2"
          strokeDasharray="2 3"
          className="stroke-line"
        />
        <path
          d="M10 2.5a7.5 7.5 0 0 1 7.5 7.5"
          fill="none"
          strokeWidth="2"
          strokeLinecap="round"
          className="stroke-current"
        />
      </svg>
    )
  if (state === 'blocked' || state === 'stopped')
    return (
      <AlertCircle
        aria-hidden
        className={cn(
          'size-5',
          state === 'blocked' ? 'text-bad' : 'text-fg-muted'
        )}
      />
    )
  return (
    <span
      aria-hidden
      className="border-fg-muted/60 block size-[1.125rem] rounded-full border-[1.5px] border-dashed"
    />
  )
}

function Row({
  icon,
  last,
  compact,
  children,
  ...rest
}: {
  icon: ReactNode
  last: boolean
  compact: boolean
  children: ReactNode
} & Record<`data-${string}`, unknown>) {
  return (
    <li
      {...rest}
      className={cn(
        'grid min-w-0 grid-cols-[1.25rem_minmax(0,1fr)] gap-x-3',
        last ? '' : compact ? 'pb-3' : 'pb-5'
      )}
    >
      <span className="relative flex justify-center">
        <span className="flex size-5 items-center justify-center">{icon}</span>
        {/* Icon to icon, never past the last item. */}
        {last ? null : (
          <span
            aria-hidden
            data-timeline-connector
            className="bg-line absolute start-1/2 top-[1.625rem] -bottom-1.5 w-px -translate-x-1/2"
          />
        )}
      </span>
      <div className="min-w-0">{children}</div>
    </li>
  )
}

/**
 * The shared timeline for phases, plan steps and todos. Consecutive completed
 * items before the first unfinished one fold into "N earlier steps", except the
 * ones marked `keepVisible`.
 */
export function PhaseTimeline({
  items,
  label,
  compact = false,
  collapseCompleted = true,
  className,
}: {
  items: TimelineItem[]
  label: string
  compact?: boolean
  collapseCompleted?: boolean
  className?: string
}) {
  const [open, setOpen] = useState(false)
  const firstOpen = items.findIndex((item) => item.state !== 'completed')
  const foldable = new Set(
    collapseCompleted && firstOpen > 0
      ? items.slice(0, firstOpen).filter((item) => !item.keepVisible)
      : []
  )
  const earlier = foldable.size
  const visible = open ? items : items.filter((item) => !foldable.has(item))
  const text = compact ? 'text-[13px] leading-5' : 'text-sm leading-5'

  return (
    <ol aria-label={label} className={cn('min-w-0', className)}>
      {earlier > 0 ? (
        <Row
          icon={
            <ChevronRightIcon
              aria-hidden
              className={cn(
                'text-fg-muted size-4 transition-transform motion-reduce:transition-none',
                open && 'rotate-90'
              )}
            />
          }
          last={false}
          compact={compact}
        >
          <button
            type="button"
            aria-expanded={open}
            onClick={() => setOpen((value) => !value)}
            className={cn(
              // The overlay makes a 44px target around the 20px line.
              'text-fg-muted hover:text-fg relative min-h-5 text-start after:absolute after:inset-x-0 after:-inset-y-3',
              text
            )}
          >
            {earlier} earlier {earlier === 1 ? 'step' : 'steps'}
          </button>
        </Row>
      ) : null}
      {visible.map((item, index) => {
        const shown = item.needsYou ? 'current' : item.state
        const quiet = item.state === 'completed' || item.state === 'upcoming'
        return (
          <Row
            key={item.id}
            icon={<TimelineIcon state={item.state} needsYou={item.needsYou} />}
            last={index === visible.length - 1}
            compact={compact}
            data-status={item.state}
            data-needs-you={item.needsYou || undefined}
            {...item.dataAttributes}
          >
            <div className="flex min-w-0 items-start gap-2">
              <div
                className={cn(
                  'min-w-0 flex-1 break-words',
                  text,
                  quiet ? 'text-fg-muted' : 'text-fg',
                  item.state === 'current' && 'font-semibold'
                )}
              >
                {item.title}
                <span className="sr-only"> ({STATE_TEXT[shown]})</span>
              </div>
              {item.needsYou ? (
                <span className="bg-warn-soft text-fg text-caption shrink-0 rounded-full px-2 py-0.5">
                  Needs you
                </span>
              ) : item.trailing ? (
                <span className="text-fg-muted shrink-0 text-xs tabular-nums">
                  {item.trailing}
                </span>
              ) : null}
            </div>
            {item.state === 'current' && item.summary ? (
              <p className={cn('text-fg mt-0.5 break-words', text)}>
                {item.summary}
              </p>
            ) : null}
            {item.state === 'blocked' || item.state === 'stopped' ? (
              <p className="text-fg-muted mt-0.5 text-xs break-words">
                <span className="font-medium">{STATE_TEXT[item.state]}</span>
                {item.reason ? <>: {item.reason}</> : null}
              </p>
            ) : null}
            {item.children ? <div className="mt-2">{item.children}</div> : null}
          </Row>
        )
      })}
    </ol>
  )
}
