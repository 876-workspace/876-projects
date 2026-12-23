import type { ReactNode } from 'react'
import type { UsageTone } from '@876/projects/contracts'
import { UsedMeter } from './used-meter'

/** One limit in full: its name, the share used, the bar and what follows from it. */
export function UsageLimitBlock({
  title,
  share,
  percent,
  tone,
  muted = false,
  children,
}: {
  title: string
  /** `85% used`, `Limit reached`; null when there is nothing to say. */
  share: string | null
  /** The bar's length; null draws no bar. */
  percent: number | null
  tone: UsageTone
  muted?: boolean
  /** Muted lines under the bar. */
  children?: ReactNode
}) {
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <div className="flex min-w-0 items-baseline justify-between gap-3">
        <span className="text-fg text-body min-w-0 truncate font-medium">
          {title}
        </span>
        {share ? (
          <span className="text-fg-muted text-small shrink-0 tabular-nums">
            {share}
          </span>
        ) : null}
      </div>
      {percent !== null ? (
        <div className="flex">
          <UsedMeter
            size="card"
            usedPercent={percent}
            tone={tone}
            muted={muted}
            label={share ? `${title}: ${share}` : title}
          />
        </div>
      ) : null}
      {children ? (
        <div className="text-fg-muted text-caption flex flex-col tabular-nums">
          {children}
        </div>
      ) : null}
    </div>
  )
}
