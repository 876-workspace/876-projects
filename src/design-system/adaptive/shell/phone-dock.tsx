'use client'

import * as React from 'react'
import Link from 'next/link'

import { EllipsisHorizontalIcon } from '@/components/ui/icons'

import { isFormFocused, subscribeFormFocus } from '../form/form-focus'
import { keyboardInset } from '../overlay/use-keyboard-inset'
import { OverlayTrigger } from '../overlay/overlay'
import {
  isModalOverlayOpen,
  subscribeOpenOverlays,
} from '../overlay/use-overlay-history'

export type PhoneDockTab = {
  key: string
  href: string
  /** Short label under the icon. */
  label: string
  /** Full name, for assistive tech when the label is shortened. */
  title: string
  icon: React.ReactNode
  /** Waiting items, shown as a badge. */
  badge?: number
  current: boolean
}

/** The software keyboard covers part of the layout viewport. */
function useKeyboardOpen(): boolean {
  const [open, setOpen] = React.useState(false)
  React.useEffect(() => {
    const viewport = window.visualViewport
    if (!viewport) return
    const update = () =>
      setOpen(keyboardInset(viewport, window.innerHeight) > 0)
    update()
    viewport.addEventListener('resize', update)
    return () => viewport.removeEventListener('resize', update)
  }, [])
  return open
}

function useFormFocus(): boolean {
  return React.useSyncExternalStore(
    subscribeFormFocus,
    isFormFocused,
    () => false
  )
}

function useModalOverlayOpen(): boolean {
  return React.useSyncExternalStore(
    subscribeOpenOverlays,
    isModalOverlayOpen,
    () => false
  )
}

/**
 * The phone's tab bar (D05, D08): the pinned destinations and More in one
 * capsule, with the search button beside it. It lines up with the top bar's
 * gutters and steps away while the keyboard is up, a modal overlay is
 * open or a form has focus. Compact only.
 */
export function PhoneDock({
  tabs,
  moreOpen,
  moreCurrent,
  onMore,
  search,
}: {
  tabs: readonly PhoneDockTab[]
  moreOpen: boolean
  /** No tab is current: the page is one of More's destinations. */
  moreCurrent: boolean
  onMore: () => void
  /** The search button, drawn after the dock. */
  search?: React.ReactNode
}) {
  const keyboardOpen = useKeyboardOpen()
  const overlayOpen = useModalOverlayOpen()
  const formFocus = useFormFocus()
  const hidden = keyboardOpen || overlayOpen || formFocus

  return (
    <div
      data-slot="mobile-dock"
      data-console-ds=""
      data-hidden={hidden ? 'true' : 'false'}
      inert={hidden || undefined}
      className="ds-dock-bar"
    >
      <nav aria-label="Projects navigation" className="ds-dock">
        {tabs.map((tab) => {
          const count = tab.badge ?? 0
          return (
            <Link
              key={tab.key}
              href={tab.href}
              aria-current={tab.current ? 'page' : undefined}
              title={tab.label === tab.title ? undefined : tab.title}
              className="ds-dock-tab"
            >
              {tab.icon}
              <span className="whitespace-nowrap">{tab.label}</span>
              {count > 0 ? (
                <span className="ds-dock-badge" aria-label={`${count} waiting`}>
                  {count > 99 ? '99+' : count}
                </span>
              ) : null}
            </Link>
          )
        })}

        <OverlayTrigger
          open={moreOpen}
          aria-label="More"
          data-active={moreCurrent}
          onClick={onMore}
          className="ds-dock-tab"
        >
          <EllipsisHorizontalIcon
            aria-hidden="true"
            className="size-6 shrink-0"
          />
          <span>More</span>
        </OverlayTrigger>
      </nav>

      {search}
    </div>
  )
}
