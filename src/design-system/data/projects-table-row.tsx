'use client'

import {
  useEffect,
  useState,
  type ReactNode,
  type MouseEvent,
  type KeyboardEvent,
} from 'react'
import { useRouter } from 'next/navigation'
import { cn } from '../../lib/utils.js'

const INTERACTIVE =
  'a,button,input,select,textarea,label,summary,[role="button"],[role="menuitem"],[contenteditable="true"]'

/** The title remains a real link; the row adds pointer and keyboard convenience. */
export function ProjectsTableRow({
  href,
  children,
  issueId,
  selected,
  onContextMenu,
  onFocus,
  className,
}: {
  /** Without an href the row is keyboard-navigable but does not open a page. */
  href?: string
  children: ReactNode
  issueId?: string
  selected?: boolean
  onContextMenu?: (event: MouseEvent<HTMLTableRowElement>) => void
  onFocus?: () => void
  className?: string
}) {
  const router = useRouter()
  // Read-only during render so StrictMode double-evaluation stays idempotent;
  // the one-shot key is consumed in the effect below.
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
      // Navigation still works when browser storage is disabled.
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
      // Storage is optional; the browser still retains the list in history.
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
    <tr
      tabIndex={0}
      data-record-row
      data-issue-id={issueId}
      data-last-viewed={returned || undefined}
      aria-selected={selected}
      data-selected={selected ? 'true' : undefined}
      className={cn(
        className,
        selected && 'bg-hover/60'
      )}
      onClick={click}
      onAuxClick={click}
      onKeyDown={keyDown}
      onContextMenu={onContextMenu}
      onFocus={onFocus}
      onClickCapture={(event) => {
        if (
          event.target instanceof Element &&
          event.target.closest('a')?.getAttribute('href') === href
        )
          remember()
      }}
    >
      {children}
    </tr>
  )
}
