'use client'

import {
  useEffect,
  useState,
  type ComponentProps,
  type FocusEventHandler,
  type ReactNode,
  type MouseEvent,
  type KeyboardEvent,
} from 'react'
import { useRouter } from 'next/navigation'

import { TableRow } from '@/design-system/data/table'
import { cn } from '@/lib/utils'

const INTERACTIVE =
  'a,button,input,select,textarea,label,summary,[role="button"],[role="menuitem"],[contenteditable="true"]'

/**
 * Interactive Console `TableRow`: keeps the subject cell as a real link while
 * adding whole-row pointer click, Enter, and ArrowUp/ArrowDown/j/k keyboard
 * navigation. Marks `data-state="selected"` so Console's `.ds-table` selected
 * row styling applies automatically.
 */
export function RecordTableRow({
  href,
  children,
  issueId,
  selected,
  onContextMenu,
  onFocus,
  className,
  onClick: propOnClick,
  onAuxClick: propOnAuxClick,
  onKeyDown: propOnKeyDown,
  onClickCapture: propOnClickCapture,
  ...restProps
}: {
  /** Without an href the row is keyboard-navigable but does not open a page. */
  href?: string
  children: ReactNode
  issueId?: string
  selected?: boolean
  onContextMenu?: (event: MouseEvent<HTMLTableRowElement>) => void
  onFocus?: FocusEventHandler<HTMLTableRowElement>
  className?: string
} & Omit<
  ComponentProps<'tr'>,
  'children' | 'onContextMenu' | 'onFocus' | 'className'
> &
  Record<`data-${string}`, string | undefined>) {
  const router = useRouter()
  const [returned, setReturned] = useState(() => {
    if (typeof window === 'undefined') return false
    try {
      return (
        sessionStorage.getItem(
          `projects:last-viewed:${window.location.pathname}`
        ) === href
      )
    } catch {
      return false
    }
  })

  useEffect(() => {
    if (!returned || !href) return
    try {
      sessionStorage.removeItem(
        `projects:last-viewed:${window.location.pathname}`
      )
    } catch {
      // Storage is optional.
    }
    const timer = window.setTimeout(() => setReturned(false), 1800)
    return () => window.clearTimeout(timer)
  }, [returned, href])

  function remember() {
    if (!href) return
    try {
      sessionStorage.setItem(
        `projects:last-viewed:${window.location.pathname}`,
        href
      )
      sessionStorage.setItem(
        `lastListUrl:${window.location.pathname}`,
        `${window.location.pathname}${window.location.search}`
      )
    } catch {
      // Storage is optional.
    }
  }

  function click(event: MouseEvent<HTMLTableRowElement>) {
    if (event.defaultPrevented || !(event.target instanceof Element)) return
    if (event.target.closest(INTERACTIVE)) return
    if (window.getSelection()?.toString()) return
    if (!href) return
    if (event.button !== 0 && event.button !== 1) return
    remember()
    if (
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.button === 1
    ) {
      event.preventDefault()
      window.open(href, '_blank', 'noopener,noreferrer')
    } else router.push(href)
  }

  function keyDown(event: KeyboardEvent<HTMLTableRowElement>) {
    if (event.target !== event.currentTarget) return
    if (event.key === 'Enter' && href) {
      event.preventDefault()
      remember()
      if (event.metaKey || event.ctrlKey)
        window.open(href, '_blank', 'noopener,noreferrer')
      else router.push(href)
    } else if (['ArrowDown', 'ArrowUp', 'j', 'k'].includes(event.key)) {
      const rows = Array.from(
        event.currentTarget
          .closest('tbody')!
          .querySelectorAll<HTMLTableRowElement>('tr[data-record-row]')
      )
      const index = rows.indexOf(event.currentTarget)
      const next =
        rows[index + (event.key === 'ArrowDown' || event.key === 'j' ? 1 : -1)]
      if (next) {
        event.preventDefault()
        next.focus()
      }
    }
  }

  return (
    <TableRow
      tabIndex={0}
      data-issue-id={issueId}
      {...restProps}
      data-record-row=""
      data-last-viewed={returned || undefined}
      aria-selected={selected}
      data-state={selected ? 'selected' : undefined}
      className={cn(
        href && 'cursor-pointer',
        'outline-none focus-visible:ring-2 focus-visible:ring-(--console-focus) focus-visible:ring-inset',
        className
      )}
      onClick={(event) => {
        propOnClick?.(event)
        click(event)
      }}
      onAuxClick={(event) => {
        propOnAuxClick?.(event)
        click(event)
      }}
      onKeyDown={(event) => {
        propOnKeyDown?.(event)
        if (!event.defaultPrevented) keyDown(event)
      }}
      onContextMenu={onContextMenu}
      onFocus={onFocus}
      onClickCapture={(event) => {
        propOnClickCapture?.(event)
        if (
          event.target instanceof Element &&
          event.target.closest('a')?.getAttribute('href') === href
        )
          remember()
      }}
    >
      {children}
    </TableRow>
  )
}
