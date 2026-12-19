'use client'

import * as React from 'react'
import Link from 'next/link'

import { useLongPress } from '../components/use-long-press'
import { ChevronRight } from '../icons'
import { cn } from '../lib/utils'
import type { PhoneRowDefinition } from './types'

function isShown(piece: React.ReactNode) {
  return (
    piece !== null && piece !== undefined && piece !== false && piece !== ''
  )
}

/**
 * The two-line phone row: primary and amount on the first line, the
 * definition's secondary pieces joined with " · " and its meta on the second.
 * A tap opens the record; a long press (or the context-menu key) asks for the
 * row's action sheet.
 */
export function PhoneRecordRow<Row>({
  row,
  definition,
  onOpenActions,
}: {
  row: Row
  definition: PhoneRowDefinition<Row>
  onOpenActions?: () => void
}) {
  const longPress = useLongPress(onOpenActions)
  const amount = definition.amount?.(row)
  const meta = definition.meta?.(row)
  const leading = definition.leading?.(row)
  const secondary = definition.secondary(row).filter(isShown)

  const href = definition.href?.(row)
  const className =
    'active:bg-accent/60 focus-visible:bg-accent/60 flex min-h-14 w-full items-center gap-3 px-[var(--876-collection-inset,1.25rem)] py-2.5 text-left outline-none'
  const content = (
    <>
      {isShown(leading) ? (
        <span data-slot="phone-record-row-leading" className="shrink-0">
          {leading}
        </span>
      ) : null}
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex min-w-0 items-baseline gap-3">
          <span
            data-slot="phone-record-row-primary"
            className="min-w-0 flex-1 truncate text-[15px]/5 font-medium"
          >
            {definition.primary(row)}
          </span>
          {isShown(amount) ? (
            <span
              data-slot="phone-record-row-amount"
              className="shrink-0 text-[15px]/5 font-medium tabular-nums"
            >
              {amount}
            </span>
          ) : null}
        </span>
        <span className="text-muted-foreground flex min-w-0 items-baseline gap-3 text-[13px]/[18px]">
          <span
            data-slot="phone-record-row-secondary"
            className="min-w-0 flex-1 truncate"
          >
            {secondary.map((piece, index) => (
              <React.Fragment key={index}>
                {index ? ' · ' : null}
                {piece}
              </React.Fragment>
            ))}
          </span>
          {isShown(meta) ? (
            <span data-slot="phone-record-row-meta" className={cn('shrink-0')}>
              {meta}
            </span>
          ) : null}
        </span>
      </span>
      {definition.chevron ? (
        <ChevronRight
          aria-hidden="true"
          data-slot="phone-record-row-chevron"
          className="text-muted-foreground size-4 shrink-0"
        />
      ) : null}
    </>
  )

  if (!href)
    return (
      <button
        type="button"
        aria-label={definition.label?.(row)}
        data-slot="phone-record-row"
        className={className}
        onClick={onOpenActions}
        {...longPress}
      >
        {content}
      </button>
    )

  return (
    <Link
      href={href}
      aria-label={definition.label?.(row)}
      data-slot="phone-record-row"
      className={className}
      onKeyDown={(event) => {
        if (!onOpenActions) return
        if (
          event.key === 'ContextMenu' ||
          (event.shiftKey && event.key === 'F10')
        ) {
          event.preventDefault()
          onOpenActions()
        }
      }}
      {...longPress}
    >
      {content}
    </Link>
  )
}
