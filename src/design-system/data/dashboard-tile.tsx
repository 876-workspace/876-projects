import * as React from 'react'

import { cn } from '@/lib/utils'
import { Skeleton } from '@/design-system/data/skeleton'

const surface =
  'bg-panel border-line rounded-card flex h-full flex-col overflow-hidden border shadow-(--console-shadow-card)'

export type DashboardTileProps = Omit<
  React.ComponentProps<'section'>,
  'title'
> & {
  title: string
  /** A period select or a short label such as "Last 30 days". */
  period?: React.ReactNode
  /** A link such as "8 to review". */
  action?: React.ReactNode
  footer?: React.ReactNode
}

function DashboardTile({
  title,
  period,
  action,
  footer,
  className,
  children,
  ...props
}: DashboardTileProps) {
  const titleId = React.useId()

  return (
    <section
      data-console-ds
      data-slot="dashboard-tile"
      aria-labelledby={titleId}
      className={cn(surface, 'text-body text-fg', className)}
      {...props}
    >
      <header className="px-card flex items-start justify-between gap-3 pt-4">
        <h2 id={titleId} className="text-heading text-fg min-w-0 truncate">
          {title}
        </h2>
        {(period || action) && (
          <div className="text-small text-fg-muted flex shrink-0 items-center gap-3">
            {period}
            {action}
          </div>
        )}
      </header>
      <div className="px-card min-h-0 flex-1 py-3">{children}</div>
      {footer && <footer className="px-card text-small pb-4">{footer}</footer>}
    </section>
  )
}

function DashboardTileSkeleton({ title }: { title?: string }) {
  return (
    <section
      data-console-ds
      data-slot="dashboard-tile"
      aria-busy="true"
      aria-label={title ? `Loading ${title}` : 'Loading'}
      className={cn(surface, 'p-card gap-3')}
    >
      <Skeleton className="h-4 w-1/3" />
      <Skeleton className="h-8 w-1/2" />
      <Skeleton className="min-h-0 flex-1" />
    </section>
  )
}

function DashboardTileEmpty({
  message = 'Nothing in this period.',
}: {
  message?: string
}) {
  return (
    <div
      data-console-ds
      className="text-small text-fg-muted flex h-full items-center justify-center text-center"
    >
      {message}
    </div>
  )
}

function DashboardTileUnavailable({
  message = "This couldn't be loaded.",
  retry,
}: {
  message?: string
  retry?: React.ReactNode
}) {
  return (
    <div
      data-console-ds
      role="status"
      className="text-small text-fg-muted flex h-full flex-col items-center justify-center gap-2 text-center"
    >
      <p>{message}</p>
      {retry}
    </div>
  )
}

export {
  DashboardTile,
  DashboardTileEmpty,
  DashboardTileSkeleton,
  DashboardTileUnavailable,
}
