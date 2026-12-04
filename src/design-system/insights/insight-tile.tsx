'use client'

import * as React from 'react'
import { AlertCircle, Info, Lock } from '@/components/ui/icons'
import { Skeleton } from '@/design-system/data/skeleton'
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/design-system/overlays/tooltip'
import { cn } from '@/lib/utils'

export type InsightState =
  | { kind: 'loading' }
  | { kind: 'ready' }
  | { kind: 'empty'; message: string }
  | { kind: 'error'; message: string; onRetry?: () => void }
  | { kind: 'unavailable'; reason: string }
  | { kind: 'stale'; asOf: string }

export type InsightTileProps = {
  title: string
  description?: string
  period?: React.ReactNode
  action?: React.ReactNode
  size?: 'compact' | 'standard' | 'wide'
  state: InsightState
  children?: React.ReactNode
  className?: string
}

export function InsightTile({
  title,
  description,
  period,
  action,
  size = 'standard',
  state,
  children,
  className,
}: InsightTileProps) {
  const id = React.useId()
  return (
    <section
      data-console-ds
      data-slot="insight-tile"
      data-size={size}
      aria-labelledby={id}
      aria-busy={state.kind === 'loading' || undefined}
      className={cn(
        'bg-panel border-line rounded-card text-body text-fg flex h-full min-w-0 flex-col gap-3 border shadow-(--console-shadow-card)',
        size === 'compact' ? 'p-3' : 'p-4',
        size === 'wide' && 'col-span-full',
        className
      )}
    >
      <header className="flex min-w-0 flex-wrap items-center justify-between gap-x-2">
        <div className="flex min-w-0 items-center gap-1">
          <h2 id={id} className="text-small text-fg-muted font-medium">
            {title}
          </h2>
          {description && (
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger
                  type="button"
                  aria-label={`About ${title}`}
                  className="text-fg-muted inline-flex min-h-11 min-w-11 items-center justify-center"
                >
                  <Info aria-hidden="true" className="size-4" />
                </TooltipTrigger>
                <TooltipContent className="max-w-64">
                  {description}
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
          )}
        </div>
        {(period || action) && (
          <div className="text-small text-fg-muted flex flex-wrap items-center gap-2 [&_a]:inline-flex [&_a]:min-h-11 [&_a]:items-center">
            {period}
            {action}
          </div>
        )}
      </header>
      <div className="min-h-12 flex-1">
        {state.kind === 'loading' ? (
          <div aria-label={`Loading ${title}`}>
            <Skeleton className="h-8 w-1/2" />
            <Skeleton className="mt-2 h-4 w-2/3" />
          </div>
        ) : null}
        {state.kind === 'empty' ? (
          <p className="text-small text-fg-muted">{state.message}</p>
        ) : null}
        {state.kind === 'error' || state.kind === 'unavailable' ? (
          <div role="status">
            <span className="text-stat text-fg-muted">—</span>
            <p className="text-small text-fg-muted flex items-center gap-1">
              {state.kind === 'error' ? (
                <AlertCircle aria-hidden="true" className="size-4 shrink-0" />
              ) : (
                <Lock aria-hidden="true" className="size-4 shrink-0" />
              )}
              {state.kind === 'error' ? state.message : state.reason}
            </p>
            {state.kind === 'error' && state.onRetry && (
              <button
                type="button"
                className="text-small min-h-11 underline"
                onClick={state.onRetry}
              >
                Retry
              </button>
            )}
          </div>
        ) : null}
        {(state.kind === 'ready' || state.kind === 'stale') && children}
        {state.kind === 'stale' && (
          <p className="text-small text-fg-muted">As of {state.asOf}</p>
        )}
      </div>
    </section>
  )
}
