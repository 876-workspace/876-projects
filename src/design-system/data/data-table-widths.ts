'use client'

import * as React from 'react'

/** Column order, widths and pins, held by the list's view. */
export interface DataTableColumnControls {
  /** Visible column ids in display order. */
  order: readonly string[]
  /** Widths the person set, in px. */
  widths: Readonly<Record<string, number>>
  pinned: readonly string[]
  onWidthsChange: (widths: Record<string, number>) => void
  onOrderChange: (columns: string[]) => void
}

export type SizedColumn = {
  id: string
  size?: number
  /** Names the record, so it takes the card's spare width. */
  grow?: boolean
}

export const SELECT_COLUMN_WIDTH = 36
export const SETTINGS_COLUMN_WIDTH = 32
/** A column without a size of its own. */
const DEFAULT_WIDTH = 160
/** The least a name column is given before the table scrolls instead. */
const NAME_MIN_WIDTH = 200
const MIN_WIDTH = 56
const MAX_WIDTH = 960
/** One arrow key press on the resize handle. */
export const RESIZE_STEP = 10

const clamp = (width: number) =>
  Math.round(Math.min(Math.max(width, MIN_WIDTH), MAX_WIDTH))

/** Pinned columns first, each part in display order. */
export function displayOrder(controls: DataTableColumnControls): string[] {
  const pinned = new Set(controls.pinned)
  return [
    ...controls.order.filter((id) => pinned.has(id)),
    ...controls.order.filter((id) => !pinned.has(id)),
  ]
}

/** The order after dropping `source` on `target`, or null when it may not. */
export function reorderColumns(
  controls: DataTableColumnControls,
  source: string | null,
  target: string
): string[] | null {
  if (!source || source === target) return null
  // A column moves inside its own part: pinned stays pinned.
  if (controls.pinned.includes(source) !== controls.pinned.includes(target))
    return null
  const order = [...controls.order]
  const from = order.indexOf(source)
  const to = order.indexOf(target)
  if (from < 0 || to < 0) return null
  order.splice(to, 0, order.splice(from, 1)[0]!)
  return order
}

/**
 * Widths and pinned offsets for a table whose columns the person controls.
 * Columns keep their own width and the name column takes the card's spare
 * width. Once the name column is resized it keeps its width too, and an empty
 * last cell takes the rest. Widths follow a drag as it moves and are reported
 * once, when it ends.
 */
export function useColumnWidths(
  columns: readonly SizedColumn[],
  controls: DataTableColumnControls | undefined,
  { selectable, settings }: { selectable: boolean; settings: boolean }
) {
  const [draft, setDraft] = React.useState<{
    id: string
    width: number
  } | null>(null)
  if (!controls) return null

  const { widths, onWidthsChange, pinned } = controls
  const lead = selectable ? SELECT_COLUMN_WIDTH : 0
  const fixed = lead + (settings ? SETTINGS_COLUMN_WIDTH : 0)
  const widthOf = (id: string) =>
    draft?.id === id
      ? draft.width
      : (widths[id] ??
        columns.find((column) => column.id === id)?.size ??
        DEFAULT_WIDTH)
  const grower = columns.find(
    (column) =>
      column.grow && widths[column.id] === undefined && draft?.id !== column.id
  )
  const growMin = grower ? Math.min(widthOf(grower.id), NAME_MIN_WIDTH) : 0
  const others = columns.reduce(
    (sum, column) => sum + (column === grower ? 0 : widthOf(column.id)),
    0
  )
  const spare = `max(${growMin}px, 100cqw - ${fixed + others}px)`
  const set = (id: string, width: number) =>
    onWidthsChange({ ...widths, [id]: clamp(width) })
  /** The width on screen, which for the name column is more than its own. */
  const shownWidth = (handle: HTMLElement, id: string) =>
    Math.round(handle.parentElement?.getBoundingClientRect().width ?? 0) ||
    widthOf(id)

  return {
    grows: Boolean(grower),
    widthOf,
    tableWidth: fixed + others + growMin,
    style: (id: string): React.CSSProperties => ({
      width: id === grower?.id ? spare : `${widthOf(id)}px`,
    }),
    /** Left offset of a pinned column, or undefined when it is not pinned. */
    offset(id: string): string | undefined {
      if (!pinned.includes(id)) return undefined
      let before = 0
      let afterName = false
      for (const column of columns) {
        if (column.id === id) break
        if (column === grower) afterName = true
        else before += widthOf(column.id)
      }
      if (afterName) return `calc(${lead + before}px + ${spare})`
      if (before === 0) return `${lead}px`
      return lead === 0 ? `${before}px` : `calc(${lead}px + ${before}px)`
    },
    nudge: (handle: HTMLElement, id: string, change: number) =>
      set(id, shownWidth(handle, id) + change),
    reset(id: string) {
      const rest = Object.entries(widths).filter(([column]) => column !== id)
      onWidthsChange(Object.fromEntries(rest))
    },
    startResize(event: React.PointerEvent<HTMLElement>, id: string) {
      if (event.button !== 0) return
      event.preventDefault()
      event.stopPropagation()
      const handle = event.currentTarget
      const startX = event.clientX
      const startWidth = shownWidth(handle, id)
      let width = startWidth
      handle.setPointerCapture?.(event.pointerId)
      const move = (moved: PointerEvent) => {
        width = clamp(startWidth + moved.clientX - startX)
        setDraft({ id, width })
      }
      const stop = () => {
        handle.removeEventListener('pointermove', move)
        handle.removeEventListener('pointerup', finish)
        handle.removeEventListener('pointercancel', stop)
        setDraft(null)
      }
      const finish = () => {
        stop()
        if (width !== startWidth) set(id, width)
      }
      handle.addEventListener('pointermove', move)
      handle.addEventListener('pointerup', finish)
      handle.addEventListener('pointercancel', stop)
    },
  }
}

export type ColumnWidths = NonNullable<ReturnType<typeof useColumnWidths>>
