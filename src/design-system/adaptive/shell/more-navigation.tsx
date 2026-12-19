'use client'

import * as React from 'react'
import Link from 'next/link'
import { Drawer } from '@base-ui/react/drawer'

import { EllipsisHorizontalIcon } from '@/components/ui/icons'
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from '@/design-system/primitives/avatar'

import { Overlay } from '../overlay/overlay'
import { useOverlayHistory } from '../overlay/use-overlay-history'

export type MoreEntry = {
  key: string
  href: string
  title: string
  icon: React.ReactNode
  current: boolean
}

export type MoreGroup = {
  key: string
  label?: string
  entries: readonly MoreEntry[]
}

export type MoreAccount = {
  name: string
  email: string
  avatar: string | null
  initials: string
}

/** Destinations that sit under the divider, at body size. */
const SECONDARY_KEYS = new Set(['settings', 'help'])

/**
 * Splits More's groups into the large primary rows and the small secondary
 * rows (Settings, Help) that follow the divider.
 */
export function splitMoreGroups(groups: readonly MoreGroup[]): {
  primary: MoreGroup[]
  secondary: MoreEntry[]
} {
  const secondary: MoreEntry[] = []
  const primary: MoreGroup[] = []
  for (const group of groups) {
    const entries = group.entries.filter((entry) => {
      if (!SECONDARY_KEYS.has(entry.key)) return true
      secondary.push(entry)
      return false
    })
    if (entries.length > 0) primary.push({ ...group, entries })
  }
  return { primary, secondary }
}

/**
 * More's content in the reference drawer's order (D13): the account header,
 * the destinations as large rows in their groups, a divider, then Settings
 * and Help at body size.
 */
export function MoreNavigation({
  groups,
  account,
  onAccount,
  onNavigate,
}: {
  groups: readonly MoreGroup[]
  account?: MoreAccount | null
  /** Opens the account sheet (profile, appearance, sessions, sign out). */
  onAccount?: () => void
  /** Called when a row is chosen, to close More. */
  onNavigate?: () => void
}) {
  const { primary, secondary } = splitMoreGroups(groups)
  return (
    <nav
      aria-label="More destinations"
      data-slot="more-nav"
      className="ds-more"
    >
      {account ? (
        <div data-slot="more-account" className="ds-more-account">
          <Avatar className="ds-more-avatar size-(--console-more-avatar)">
            {account.avatar ? (
              <AvatarImage src={account.avatar} alt="" />
            ) : null}
            <AvatarFallback className="bg-accent-solid text-on-accent font-semibold">
              {account.initials}
            </AvatarFallback>
          </Avatar>
          <span className="ds-more-account-text">
            <span className="ds-more-account-name">
              {account.name || account.email}
            </span>
            <span className="ds-more-account-email">{account.email}</span>
          </span>
          {onAccount ? (
            <button
              type="button"
              aria-label="Open account"
              aria-haspopup="dialog"
              onClick={onAccount}
              className="ds-more-account-button"
            >
              <EllipsisHorizontalIcon aria-hidden="true" className="size-5" />
            </button>
          ) : null}
        </div>
      ) : null}

      {primary.map((group) => (
        <section
          key={group.key}
          aria-label={group.label}
          data-slot="more-group"
          className="ds-more-group"
        >
          {group.label ? (
            <h2 className="ds-more-group-label">{group.label}</h2>
          ) : null}
          {group.entries.map((entry) => (
            <Link
              key={entry.key}
              href={entry.href}
              aria-current={entry.current ? 'page' : undefined}
              onClick={onNavigate}
              className="ds-more-row"
            >
              <span aria-hidden="true" className="ds-more-row-icon">
                {entry.icon}
              </span>
              <span className="ds-more-row-label">{entry.title}</span>
            </Link>
          ))}
        </section>
      ))}

      {secondary.length > 0 ? (
        <>
          <hr className="ds-more-divider" />
          <div data-slot="more-secondary" className="ds-more-group">
            {secondary.map((entry) => (
              <Link
                key={entry.key}
                href={entry.href}
                aria-current={entry.current ? 'page' : undefined}
                onClick={onNavigate}
                className="ds-more-row"
                data-size="secondary"
              >
                <span aria-hidden="true" className="ds-more-row-icon">
                  {entry.icon}
                </span>
                <span className="ds-more-row-label">{entry.title}</span>
              </Link>
            ))}
          </div>
        </>
      ) : null}
    </nav>
  )
}

export type MorePresentation = 'sheet' | 'drawer'

/**
 * More, presented as a bottom sheet (the default the live dock ships) or a
 * left side drawer (85% wide, at most 360, scrim, swipe left to close). D13
 * is open: the gallery shows both so the owner can choose on a phone.
 */
export function MoreOverlay({
  presentation = 'sheet',
  open,
  onOpenChange,
  children,
}: {
  presentation?: MorePresentation
  open: boolean
  onOpenChange: (open: boolean) => void
  children: React.ReactNode
}) {
  if (presentation === 'drawer')
    return (
      <MoreDrawer open={open} onOpenChange={onOpenChange}>
        {children}
      </MoreDrawer>
    )
  return (
    <Overlay
      id="shell.more"
      intent="inspector"
      // The dock, and so More, exists only on phones; it is a sheet at any
      // width it is open at, never a docked panel.
      presentationOverride={{ medium: 'sheet', expanded: 'sheet' }}
      detents={[1]}
      open={open}
      onOpenChange={onOpenChange}
      title="More"
      description="Every other place in Projects"
    >
      {children}
    </Overlay>
  )
}

function MoreDrawer({
  open,
  onOpenChange,
  children,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  children: React.ReactNode
}) {
  const close = React.useCallback(() => onOpenChange(false), [onOpenChange])
  // D11: back closes the drawer first, as it does every other overlay.
  useOverlayHistory('shell.more', open, close, {
    intent: 'inspector',
    modal: true,
  })
  return (
    <Drawer.Root
      open={open}
      onOpenChange={(next) => !next && close()}
      swipeDirection="left"
    >
      <Drawer.Portal>
        <Drawer.Backdrop
          data-slot="overlay-scrim"
          data-console-ds=""
          className="ds-overlay-scrim"
        />
        <Drawer.Viewport className="ds-more-drawer-viewport">
          <Drawer.Popup
            data-slot="more-drawer"
            data-console-ds=""
            aria-label="More"
            className="ds-more-drawer"
          >
            <Drawer.Title className="sr-only">More</Drawer.Title>
            <Drawer.Description className="sr-only">
              Every other place in Projects
            </Drawer.Description>
            {children}
          </Drawer.Popup>
        </Drawer.Viewport>
      </Drawer.Portal>
    </Drawer.Root>
  )
}
