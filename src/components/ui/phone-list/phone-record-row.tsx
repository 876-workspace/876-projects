'use client'

import * as React from 'react'
import Link from 'next/link'

import { useLongPress } from '../components/use-long-press'
import { ChevronRight } from '../icons'
import type { PhoneRowDefinition } from './types'

function isShown(piece: React.ReactNode) {
  return (
    piece !== null && piece !== undefined && piece !== false && piece !== ''
  )
}

/**
 * The phone row: the mark, the title in up to two lines over one muted line of
 * the definition's secondary pieces joined with " · ", and one trailing value,
 * its amount or else its meta. A row with both puts the meta at the end of the
 * muted line.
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
  // One trailing value: beside an amount, the meta joins the muted line.
  const secondary = [
    ...definition.secondary(row),
    isShown(amount) ? meta : null,
  ].filter(isShown)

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
        <span
          data-slot="phone-record-row-primary"
          className="line-clamp-2 text-[15px]/5 font-medium break-words"
        >
          {definition.primary(row)}
        </span>
        {secondary.length ? (
          <span
            data-slot="phone-record-row-secondary"
            className="text-muted-foreground truncate text-[13px]/[18px]"
          >
            {secondary.map((piece, index) => (
              <React.Fragment key={index}>
                {index ? ' · ' : null}
                {piece}
              </React.Fragment>
            ))}
          </span>
        ) : null}
      </span>
      {isShown(amount) ? (
        <span
          data-slot="phone-record-row-amount"
          className="max-w-[40%] shrink-0 truncate text-[15px]/5 font-medium tabular-nums"
        >
          {amount}
        </span>
      ) : isShown(meta) ? (
        <span
          data-slot="phone-record-row-meta"
          // A badge that draws nothing leaves no gap behind.
          className="text-muted-foreground max-w-[40%] shrink-0 truncate text-[13px]/[18px] empty:hidden"
        >
          {meta}
        </span>
      ) : null}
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
