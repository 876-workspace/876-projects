'use client'

import type { ComponentProps } from 'react'
import { formatAgo, type FleetUsageSummary } from '@876/projects/contracts'
import { AiBrandIcon } from '@/ai/branding/react/ai-brand-icon'
import { providerIdentity } from '@/features/fleet/fleet-view-model'
import { cn } from '@/lib/utils'
import type { UsagePhase } from '@/types/usage'

const STROKE = 3

/** The ring alone, for a provider chip or inline use; no button. */
export function UsageRingGraphic({
  percent,
  tone,
  size,
  stroke = STROKE,
  showNumber = true,
  muted = false,
  loading = false,
}: {
  percent: number | null
  tone: FleetUsageSummary['ring']['tone']
  size: number
  stroke?: number
  showNumber?: boolean
  /** An older reading: the same ring, quieter. */
  muted?: boolean
  /** Nothing to show yet: a dashed ring with a soft pulse. */
  loading?: boolean
}) {
  const radius = (size - stroke) / 2
  const circumference = 2 * Math.PI * radius
  const arc =
    percent === null ? 0 : (Math.min(100, percent) / 100) * circumference
  return (
    <span
      data-tone={tone}
      data-state={loading ? 'loading' : percent === null ? 'empty' : 'ready'}
      data-muted={muted || undefined}
      className={cn(
        'relative inline-flex shrink-0 items-center justify-center text-(--tone)',
        muted && 'opacity-50',
        loading && 'animate-pulse motion-reduce:animate-none'
      )}
      style={{ width: size, height: size }}
    >
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        aria-hidden
      >
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={stroke}
          className="stroke-line"
          strokeDasharray={percent === null ? '3 3' : undefined}
          opacity={percent === null ? 0.7 : 1}
        />
        {percent !== null ? (
          <circle
            data-testid="usage-ring-arc"
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            strokeWidth={stroke}
            strokeLinecap="round"
            stroke="currentColor"
            strokeDasharray={`${arc} ${circumference}`}
            transform={`rotate(-90 ${size / 2} ${size / 2})`}
            className="transition-[stroke-dasharray] duration-300 motion-reduce:transition-none"
          />
        ) : null}
      </svg>
      {showNumber && !loading ? (
        <span
          className="text-fg absolute inset-0 flex items-center justify-center text-[0.6875rem] leading-none font-medium tabular-nums"
          aria-hidden
        >
          {percent === null ? '–' : Math.round(percent)}
        </span>
      ) : null}
    </span>
  )
}

/** What the ring says aloud; an older number always ends with its age. */
function ringLabel(
  summary: FleetUsageSummary | null,
  phase: UsagePhase,
  old: boolean,
  now: number
): string {
  if (!summary)
    return phase === 'loading' ? 'Usage: loading' : 'Usage could not be loaded'
  const { label, readAt } = summary.ring
  return old && !summary.ring.old && readAt !== null
    ? `${label}, read ${formatAgo(readAt, now)}`
    : label
}

/**
 * The compact usage control: a ring showing the most-used limit as a number,
 * coloured by how close it is to full, with the provider's mark at its
 * bottom-right. It keeps its size while loading, after a failure (a dashed
 * ring) and with an older reading (muted). Opens the usage sheet.
 */
export function UsageRing({
  summary,
  phase = 'ready',
  old = false,
  now = 0,
  size = 32,
  onOpen,
  className,
  ...props
}: {
  summary: FleetUsageSummary | null
  phase?: UsagePhase
  /** The summary itself is not the latest; see `UsageSummaryState.old`. */
  old?: boolean
  now?: number
  size?: number
  onOpen?: () => void
} & Omit<ComponentProps<'button'>, 'onClick' | 'children'>) {
  const provider = summary?.ring.providerKey
    ? providerIdentity(summary.ring.providerKey)
    : null
  return (
    <button
      type="button"
      aria-label={ringLabel(summary, phase, old, now)}
      data-testid="usage-ring"
      onClick={onOpen}
      className={cn(
        'focus-visible:outline-info relative inline-flex shrink-0 items-center justify-center rounded-full outline-none focus-visible:outline-2 focus-visible:outline-offset-2',
        className
      )}
      style={{ width: size + 8, height: size + 8 }}
      {...props}
    >
      <UsageRingGraphic
        percent={summary?.ring.percent ?? null}
        tone={summary?.ring.tone ?? 'neutral'}
        size={size}
        muted={summary !== null && (old || summary.ring.old)}
        loading={phase === 'loading'}
      />
      {provider ? (
        <span
          data-testid="usage-ring-provider"
          className="bg-frame absolute right-1 bottom-1 flex size-3.5 items-center justify-center rounded-full"
        >
          <AiBrandIcon
            iconKey={provider.iconKey}
            name={provider.name}
            size={14}
          />
        </span>
      ) : null}
    </button>
  )
}
