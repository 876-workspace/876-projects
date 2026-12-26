'use client'

import type { UsageFigures } from '@876/projects/contracts'

import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/design-system/overlays/tooltip'
import { cn } from '@/lib/utils'

import { MovingNumber } from './moving-number'
import { formatAmount, formatCompactNumber } from './usage-amounts'
import { shownFigures, type ShownFigure } from './work-usage-model'

/** A figure that nobody reported. It is never shown as 0. */
export function MissingFigure() {
  return (
    <>
      <span aria-hidden="true">—</span>
      <span className="sr-only">Not known</span>
    </>
  )
}

export function FigureValue({
  value,
  currency,
}: Pick<ShownFigure, 'value' | 'currency'>) {
  if (value === null) return <MissingFigure />
  return (
    <MovingNumber
      value={Number(value)}
      format={(shown) =>
        typeof value === 'number'
          ? formatCompactNumber(shown)
          : (formatAmount(shown, currency) ?? '')
      }
    />
  )
}

/** Tokens, their API-price value and what was paid, in one row. */
export function UsageFiguresRow({
  figures,
  className,
}: {
  figures: UsageFigures
  className?: string
}) {
  return (
    <TooltipProvider>
      <dl
        className={cn(
          'grid grid-cols-2 gap-3 tabular-nums sm:grid-cols-3',
          className
        )}
      >
        {shownFigures(figures).map((figure) => (
          <div key={figure.key} className="min-w-0">
            <dt className="text-caption text-fg-muted">
              {figure.tooltip ? (
                <Tooltip>
                  <TooltipTrigger
                    type="button"
                    className="cursor-help text-left underline decoration-dotted underline-offset-2"
                  >
                    {figure.label}
                  </TooltipTrigger>
                  <TooltipContent>{figure.tooltip}</TooltipContent>
                </Tooltip>
              ) : (
                figure.label
              )}
            </dt>
            <dd className="text-heading text-fg font-medium break-words">
              <FigureValue {...figure} />
            </dd>
          </div>
        ))}
      </dl>
    </TooltipProvider>
  )
}
