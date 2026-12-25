'use client'

import * as React from 'react'
import { Drawer } from '@base-ui/react/drawer'

import {
  GroupedList,
  GroupedListRow,
  GroupedListSection,
} from '@/design-system/navigation/grouped-list'
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from '@/design-system/primitives/avatar'

import { Overlay } from '../overlay/overlay'
import { PHONE_SHEET_DETENTS } from '../overlay/presentation'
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

/** Destinations that sit in their own card at the end. */
const SECONDARY_KEYS = new Set(['settings', 'help'])

/**
 * Splits More's groups into the labelled group cards and the entries
 * (Settings, Help) that get a card of their own at the end.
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
 * More's content as inset grouped cards, top to bottom: the profile card,
 * Appearance, one card per navigation group under its label, Settings (and
 * Help) in a card of their own, the account rows, then sign out. Every
 * navigation row is the same `GroupedListRow`. Appearance, the account rows and
 * sign out come in as slots, so this file imports no shell code.
 */
export function MoreNavigation({
  groups,
  account,
  appearance,
  accountRows,
  signOut,
  onNavigate,
}: {
  groups: readonly MoreGroup[]
  account?: MoreAccount | null
  /** The rows of the Appearance card: theme and Reduce visual effects. */
  appearance?: React.ReactNode
  /** The rows of the card after Settings and Help: Notifications, Sessions. */
  accountRows?: React.ReactNode
  /** The rows of the last card: the sign-out rows. */
  signOut?: React.ReactNode
  /** Called when a row is chosen, to close More. */
  onNavigate?: () => void
}) {
  const { primary, secondary } = splitMoreGroups(groups)
  const row = (entry: MoreEntry) => (
    <GroupedListRow
      key={entry.key}
      icon={entry.icon}
      title={entry.title}
      href={entry.href}
      current={entry.current}
      onClick={onNavigate}
    />
  )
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
        </div>
      ) : null}

      <GroupedList tone="sheet">
        {appearance ? (
          <GroupedListSection data-slot="more-appearance" label="Appearance">
            {appearance}
          </GroupedListSection>
        ) : null}
        {primary.map((group) => (
          <GroupedListSection
            key={group.key}
            aria-label={group.label}
            data-slot="more-group"
            label={group.label}
          >
            {group.entries.map(row)}
          </GroupedListSection>
        ))}
        {secondary.length > 0 ? (
          <GroupedListSection data-slot="more-secondary">
            {secondary.map(row)}
          </GroupedListSection>
        ) : null}
        {accountRows ? (
          <GroupedListSection data-slot="more-account-rows">
            {accountRows}
          </GroupedListSection>
        ) : null}
        {signOut ? (
          <GroupedListSection data-slot="more-sign-out">
            {signOut}
          </GroupedListSection>
        ) : null}
      </GroupedList>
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
      // Opens at the medium detent; drag up for the large one.
      detents={PHONE_SHEET_DETENTS}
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
