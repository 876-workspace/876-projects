'use client'

import * as React from 'react'

import { cn } from '@/lib/utils'
import { ChevronRight } from '@/components/ui/icons'

/**
 * Phone rows guessed from a table's columns, for lists that have no `phoneRow`
 * yet. Phases 7 to 10 of the interface standard give each one its own; the last
 * removes this file.
 *
 * How a column shows in the phone row: `primary` is the leading content,
 * `meta` joins the muted line under it, `trailing` sits on the right, and
 * `hidden` is left out. Set it on a column as `meta: { mobile: 'hidden' }`;
 * without it the first column is primary, `status` and `actions` are trailing,
 * `select` is hidden and everything else is meta.
 */
export type DataTableMobileRole = 'primary' | 'meta' | 'trailing' | 'hidden'

/** One cell of a row, already rendered. */
export type InferredPhoneCell = {
  id: string
  role?: DataTableMobileRole
  empty: boolean
  content: React.ReactNode
}

/** Side padding of a phone row, in px. Matches `.ds-mrow` in phone.css. */
const ROW_PAD = 14
/** The phone row shows at most this many meta values. */
const MAX_META_VALUES = 2
/** How many meta cells are rendered, so empty ones can drop out and others fill in. */
const MAX_META_CANDIDATES = 6

const HIDDEN = new Set(['select', 'rowNumber'])
const TRAILING = new Set(['status', 'actions'])

function roleOf(cell: InferredPhoneCell, first: boolean): DataTableMobileRole {
  if (cell.role) return cell.role
  if (HIDDEN.has(cell.id)) return 'hidden'
  if (TRAILING.has(cell.id)) return 'trailing'
  return first ? 'primary' : 'meta'
}

/**
 * One phone row. After layout it settles two things the markup cannot know:
 * the meta line shows the first two cells that have something to say (a cell
 * whose content is empty, a dash, or only a logo drops out), and the meta line
 * and hairline start under the title text, not under the avatar, which it finds
 * by measuring where the lead's link begins. It runs again when the row is
 * shown, since the phone list has no size on desktop.
 */
export function InferredPhoneRow({
  cells,
  className,
  clickable,
  ...props
}: Omit<React.ComponentProps<'li'>, 'children'> & {
  cells: readonly InferredPhoneCell[]
  clickable?: boolean
}) {
  const ref = React.useRef<HTMLLIElement>(null)

  React.useLayoutEffect(() => {
    const row = ref.current
    if (!row) return
    const rowElement: HTMLLIElement = row

    function measure() {
      let shown = 0
      rowElement
        .querySelectorAll<HTMLElement>('.ds-mrow-meta > span')
        .forEach((span) => {
          const text = (span.innerText ?? span.textContent ?? '').trim()
          // A bare dash or a "+4" overflow count says nothing on its own.
          const isEmpty = text === '' || text === '—' || /^\+\d+$/.test(text)
          const hide = isEmpty || shown >= MAX_META_VALUES
          span.hidden = hide
          if (!hide) shown += 1
        })
      rowElement.dataset.metaReady = 'true'

      const link = rowElement.querySelector<HTMLElement>('.ds-mrow-lead a')
      if (!link) return
      const indent = `${Math.max(
        0,
        Math.round(
          link.getBoundingClientRect().left -
            rowElement.getBoundingClientRect().left
        ) - ROW_PAD
      )}px`
      if (rowElement.style.getPropertyValue('--mrow-indent') !== indent) {
        rowElement.style.setProperty('--mrow-indent', indent)
      }
    }

    measure()
    // Once more after the first paint, when styles and cell effects settled.
    const frame = requestAnimationFrame(measure)
    if (typeof ResizeObserver === 'undefined') {
      return () => cancelAnimationFrame(frame)
    }
    const resize = new ResizeObserver(measure)
    resize.observe(rowElement)
    // Cells that settle after mount (an avatar swapping to its fallback)
    // change what the meta line has to say.
    const mutation = new MutationObserver(measure)
    mutation.observe(rowElement, {
      childList: true,
      subtree: true,
      characterData: true,
    })
    return () => {
      cancelAnimationFrame(frame)
      resize.disconnect()
      mutation.disconnect()
    }
  }, [])

  const firstId = cells.find((cell) => !HIDDEN.has(cell.id))?.id
  const pick = (role: DataTableMobileRole) =>
    cells.filter((cell) => roleOf(cell, cell.id === firstId) === role)
  const meta = pick('meta')
    .filter((cell) => !cell.empty)
    .slice(0, MAX_META_CANDIDATES)
  const trailing = pick('trailing')
  const content = (cell: InferredPhoneCell) => (
    <React.Fragment key={cell.id}>{cell.content}</React.Fragment>
  )

  return (
    <li
      ref={ref}
      className={cn('ds-mrow', className)}
      data-clickable={clickable ? 'true' : undefined}
      {...props}
    >
      <div className="ds-mrow-lead">{pick('primary').map(content)}</div>
      {meta.length > 0 ? (
        <div className="ds-mrow-meta">
          {meta.map((cell) => (
            <span key={cell.id}>{cell.content}</span>
          ))}
        </div>
      ) : null}
      {trailing.length > 0 ? (
        <div
          className="ds-mrow-trailing"
          onClick={(event) => event.stopPropagation()}
        >
          {trailing.map(content)}
        </div>
      ) : null}
      <ChevronRight aria-hidden="true" className="ds-mrow-chevron size-4" />
    </li>
  )
}
