import * as React from 'react'
import Link from 'next/link'

import { cn } from '@/lib/utils'
import { ChevronRight } from '@/components/ui/icons'

export type ListRowProps = {
  href?: string
  onClick?: React.MouseEventHandler<HTMLElement>
  /** An `IconTile`, avatar or status dot. Sits in a 40 box. */
  leading?: React.ReactNode
  title: React.ReactNode
  subtitle?: React.ReactNode
  meta?: React.ReactNode
  trailing?: React.ReactNode
  className?: string
}

/**
 * A touch-friendly collection row: leading tile, a 14/500 title over a 13
 * muted line, meta and trailing on the right, and a chevron when the row opens
 * something. 68 tall, with a hairline between rows in a `ListRowGroup`.
 */
function ListRow({
  href,
  onClick,
  leading,
  title,
  subtitle,
  meta,
  trailing,
  className,
}: ListRowProps) {
  const content = (
    <>
      {leading ? (
        <span className="flex size-10 shrink-0 items-center justify-center">
          {leading}
        </span>
      ) : null}
      <span className="min-w-0 flex-1">
        <span className="text-body text-fg block truncate font-medium">
          {title}
        </span>
        {subtitle ? (
          <span className="text-small text-fg-muted block truncate">
            {subtitle}
          </span>
        ) : null}
      </span>
      {meta || trailing ? (
        <span className="ml-2 flex shrink-0 flex-col items-end gap-1">
          {meta ? (
            <span className="text-small text-fg-muted max-w-24 truncate tabular-nums">
              {meta}
            </span>
          ) : null}
          {trailing ? <span>{trailing}</span> : null}
        </span>
      ) : null}
      {href || onClick ? (
        <ChevronRight className="text-fg-faint size-4 shrink-0" />
      ) : null}
    </>
  )

  const rowClassName = cn(
    'focus-visible:ring-(--console-focus) flex min-h-17 w-full items-center gap-3 px-card text-left transition-colors outline-none focus-visible:ring-2 focus-visible:ring-inset',
    href || onClick
      ? 'hover:bg-hover active:bg-hover md:rounded-row md:hover:bg-raised md:hover:shadow-[0_0_0_1px_var(--console-border),0_1px_3px_rgb(16_24_40/0.06)]'
      : undefined,
    className
  )

  return (
    <li
      data-console-ds
      data-slot="list-row"
      data-has-leading={leading ? 'true' : undefined}
      className="relative"
    >
      {href ? (
        <Link href={href} className={rowClassName}>
          {content}
        </Link>
      ) : onClick ? (
        <button type="button" onClick={onClick} className={rowClassName}>
          {content}
        </button>
      ) : (
        <div className={rowClassName}>{content}</div>
      )}
    </li>
  )
}

/** A card of `ListRow`s with a painted hairline between them. */
function ListRowGroup({ className, ...props }: React.ComponentProps<'ul'>) {
  return (
    <ul
      data-console-ds
      data-slot="list-row-group"
      className={cn(
        // From md the rows sit one inset inside the card, so a hovered row
        // lifts into a rounded tile that never touches the card's edge.
        'bg-panel border-line rounded-card md:p-2 [&>[data-slot=list-row]:not(:last-child)]:after:bg-divider overflow-hidden border [&>[data-has-leading=true]:not(:last-child)]:after:left-[calc(var(--console-card-pad)+52px)] [&>[data-slot=list-row]:not(:last-child)]:after:absolute [&>[data-slot=list-row]:not(:last-child)]:after:right-(--console-card-pad) [&>[data-slot=list-row]:not(:last-child)]:after:bottom-0 [&>[data-slot=list-row]:not(:last-child)]:after:h-px [&>[data-slot=list-row]:not([data-has-leading=true]):not(:last-child)]:after:left-(--console-card-pad)',
        className
      )}
      {...props}
    />
  )
}

export { ListRow, ListRowGroup }
