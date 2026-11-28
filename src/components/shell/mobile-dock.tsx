'use client'

import type {
  NavEntry,
  NavGroupDefinition,
} from '@876/projects/shared/core/access/index'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useState } from 'react'

import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from '@/components/ui/components/avatar'
import { ChevronLeft, EllipsisHorizontalIcon } from '@/components/ui/icons'
import { isActiveProjectsPath } from '@/design-system/layout/nav-path'
import type { CreateAction } from '@/lib/auth/create-actions'

import { AccountSheet, getInitials } from './account-sheet.js'
import {
  BottomSheet,
  BottomSheetContent,
  BottomSheetDescription,
  BottomSheetTitle,
  BottomSheetTrigger,
} from './bottom-sheet.js'
import { NavIcon } from './nav-icons.js'
import { PhoneSearch } from './phone-search.js'
import { PhoneTitleBar } from './phone-title-bar.js'
import { useShellChrome } from './shell-chrome.js'

/** Maximum primary destinations in the phone tab bar before More. */
const MAX_PRIMARY_TABS = 4

/**
 * Projects' own main destinations in dock order. Every other reachable
 * destination lives in the More sheet.
 */
const ROOT_DOCK_ORDER = ['dashboard', 'my-work', 'projects', 'issues']

/** Short tab labels by entry key so labels never clip on a 375px phone. */
const DOCK_LABELS: Record<string, string> = {
  dashboard: 'Home',
  home: 'Home',
  'my-work': 'My Work',
  projects: 'Projects',
  issues: 'Issues',
  initiatives: 'Plans',
  calendar: 'Calendar',
  delivery: 'Runs',
  notifications: 'Alerts',
}

/** Longest label that fits a 5-slot dock tab at 375px without clipping. */
const DOCK_LABEL_MAX = 9

/** Shared plain sidebar-style row styling for links inside the More sheet. */
const MORE_NAV_ROW_CLASS =
  'projects-nav-item [&:not([aria-current=page])_svg]:text-fg-muted h-12 gap-3 px-3 text-[15px] [&_svg]:size-5'

function prettyGroupLabel(key: string): string {
  return key
    .split('-')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ')
}

function prettySegmentLabel(segment: string): string {
  return segment
    .split('-')
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ')
}

/**
 * A label short enough for a phone tab. A known key wins; otherwise the title
 * is used whole if it fits, then its first word, then its first nine characters.
 */
export function dockLabel(entry: NavEntry): string {
  const known = DOCK_LABELS[entry.key]
  if (known) return known

  const title = entry.title.trim()
  if (title.length <= DOCK_LABEL_MAX) return title

  const firstWord = title.split(/\s+/)[0] ?? title
  return firstWord.slice(0, DOCK_LABEL_MAX)
}

export type DockEntries = {
  tabs: NavEntry[]
  /** Remaining destinations, grouped for the More sheet. */
  remaining: NavGroupDefinition[]
}

/**
 * Splits Projects' permission-filtered navigation into up to four primary dock
 * tabs (preferring Home, My Work, Projects, Issues) and the remaining groups
 * for the More sheet.
 */
export function splitDockEntries(
  navigation: readonly NavGroupDefinition[]
): DockEntries {
  const entries = navigation.flatMap((group) => group.entries)
  const tabs: NavEntry[] = []
  const tabKeys = new Set<string>()

  for (const key of ROOT_DOCK_ORDER) {
    const found = entries.find((entry) => entry.key === key)
    if (found && !tabKeys.has(found.key)) {
      tabs.push(found)
      tabKeys.add(found.key)
    }
  }

  if (tabs.length < MAX_PRIMARY_TABS) {
    for (const entry of entries) {
      if (tabs.length >= MAX_PRIMARY_TABS) break
      if (tabKeys.has(entry.key) || entry.key === 'settings') continue
      tabs.push(entry)
      tabKeys.add(entry.key)
    }
  }

  const remaining: NavGroupDefinition[] = []
  for (const group of navigation) {
    const rest = group.entries.filter((entry) => !tabKeys.has(entry.key))
    if (rest.length === 0) continue
    remaining.push({
      ...group,
      label: group.label ?? prettyGroupLabel(group.key),
      entries: rest,
    })
  }

  return { tabs, remaining }
}

export type PhoneBack = { href: string; label: string }

/** Direct settings destinations whose path has three segments. */
const MULTI_SEGMENT_SETTINGS_ROUTES = new Set(['/settings/integrations/github'])

/**
 * Where the phone's round back button goes from `pathname`, or null on a
 * top-level screen (Console D05).
 *
 * Settings is a pushed index: `/settings` goes back to Home (`/`), settings
 * pages go back to `/settings`, and nested settings detail screens (e.g.
 * `/settings/teams/[id]`) go back to their settings section. Other pushed
 * detail/sub-screens go back to the root destination that opened them.
 */
export function phoneBackTarget(
  pathname: string,
  navigation: readonly NavGroupDefinition[]
): PhoneBack | null {
  const normalized =
    pathname.length > 1 && pathname.endsWith('/')
      ? pathname.slice(0, -1)
      : pathname

  if (!normalized || normalized === '/') return null

  if (normalized === '/settings') {
    return { href: '/', label: 'Home' }
  }

  if (normalized.startsWith('/settings/')) {
    const segments = normalized.split('/').filter(Boolean)
    if (segments.length <= 2 || MULTI_SEGMENT_SETTINGS_ROUTES.has(normalized)) {
      return { href: '/settings', label: 'Settings' }
    }
    const sectionSegment = segments[1]
    return {
      href: `/settings/${sectionSegment}`,
      label: prettySegmentLabel(sectionSegment),
    }
  }

  if (normalized === '/install') {
    return { href: '/', label: 'Home' }
  }

  const allEntries = navigation.flatMap((group) => group.entries)
  if (allEntries.some((entry) => entry.href === normalized)) {
    return null
  }

  const opener = allEntries
    .filter(
      (entry) =>
        entry.href !== '/' &&
        entry.href !== normalized &&
        isActiveProjectsPath(normalized, entry.href)
    )
    .sort((left, right) => right.href.length - left.href.length)[0]

  if (opener) {
    return { href: opener.href, label: opener.title }
  }

  if (normalized.startsWith('/triage/')) {
    return { href: '/triage', label: 'Triage' }
  }
  if (normalized.startsWith('/notifications/')) {
    return { href: '/notifications', label: 'Notifications' }
  }
  if (normalized.startsWith('/teams/')) {
    return { href: '/teams', label: 'Teams' }
  }
  if (normalized.startsWith('/task-lists/')) {
    return { href: '/task-lists', label: 'Task lists' }
  }

  return null
}

function formatBadgeCount(count: number): string {
  return count > 99 ? '99+' : String(count)
}

/**
 * The phone's navigation on Console's iPhone-app patterns (D05):
 * - One floating translucent tab bar on every screen (4 main destinations +
 *   More) with a separate round Search button beside it.
 * - Pushed screens (Settings, detail records) show a round translucent back
 *   button at top left instead of replacing the dock.
 * - Bold large page titles collapse into a centred translucent bar on scroll.
 * - More opens a swipeable bottom sheet with plain sidebar-style navigation
 *   (neutral line icons in fg-muted, 48px rows, muted group labels, no inset
 *   cards or chevrons) and an account row that opens the full-height Account
 *   sheet.
 */
export function MobileDock({
  navigation,
  badges = {},
  settingsEntries = [],
  createActions = [],
  quickCreateEnabled = false,
  showSearch = true,
  notificationCount: notificationCountProp,
  triageCount: triageCountProp,
}: {
  navigation: readonly NavGroupDefinition[]
  /** Optional counts of waiting items by entry key, shown as a red badge. */
  badges?: Readonly<Record<string, number | undefined>>
  /** Reachable settings pages offered inside PhoneSearch. */
  settingsEntries?: readonly {
    label: string
    href: string
    icon: string
    keywords?: string[]
  }[]
  createActions?: readonly CreateAction[]
  quickCreateEnabled?: boolean
  showSearch?: boolean
  notificationCount?: number
  triageCount?: number | null
}) {
  const pathname = usePathname()
  const chrome = useShellChrome()
  const [moreOpen, setMoreOpen] = useState(false)

  const notificationCount =
    notificationCountProp ?? chrome?.notificationCount ?? 0
  const triageCount =
    triageCountProp !== undefined
      ? triageCountProp
      : (chrome?.triageCount ?? null)

  const { tabs, remaining } = splitDockEntries(navigation)
  const activeTab = tabs.find((tab) => isActiveProjectsPath(pathname, tab.href))
  const back = phoneBackTarget(pathname, navigation)
  const navHrefs = new Set(
    navigation.flatMap((group) => group.entries.map((entry) => entry.href))
  )
  const showActivityTriage = triageCount !== null && !navHrefs.has('/triage')
  const showActivityNotifications = !navHrefs.has('/notifications')
  const showActivity = showActivityTriage || showActivityNotifications

  const closeMore = () => setMoreOpen(false)
  const moreWaitingCount = notificationCount + (triageCount ?? 0)

  return (
    <>
      {back ? (
        <Link
          href={back.href}
          aria-label={`Back to ${back.label}`}
          data-slot="context-back"
          className="projects-phone-back focus-visible:outline-info focus-visible:outline-2 focus-visible:outline-offset-2 sm:hidden"
        >
          <ChevronLeft aria-hidden="true" className="size-5" />
        </Link>
      ) : null}

      <PhoneTitleBar />

      <div data-slot="mobile-dock" className="projects-dock-bar sm:hidden">
        <nav aria-label="Projects navigation" className="projects-dock">
          {tabs.map((entry) => {
            const count = badges[entry.key] ?? 0
            return (
              <Link
                key={entry.key}
                href={entry.href}
                aria-current={entry === activeTab ? 'page' : undefined}
                className="projects-dock-tab focus-visible:outline-info focus-visible:outline-2 focus-visible:outline-offset-1"
              >
                <NavIcon icon={entry.icon} className="size-6 shrink-0" />
                <span className="whitespace-nowrap">{dockLabel(entry)}</span>
                {count > 0 ? (
                  <span
                    className="projects-dock-badge"
                    aria-label={`${count} waiting`}
                  >
                    {formatBadgeCount(count)}
                  </span>
                ) : null}
              </Link>
            )
          })}

          <BottomSheet open={moreOpen} onOpenChange={setMoreOpen}>
            <BottomSheetTrigger
              aria-label="More"
              data-active={!activeTab}
              className="projects-dock-tab focus-visible:outline-info focus-visible:outline-2 focus-visible:outline-offset-1"
            >
              <EllipsisHorizontalIcon
                aria-hidden="true"
                className="size-6 shrink-0"
              />
              <span>More</span>
              {moreWaitingCount > 0 ? (
                <span
                  className="projects-dock-badge"
                  aria-label={`${moreWaitingCount} waiting`}
                >
                  {formatBadgeCount(moreWaitingCount)}
                </span>
              ) : null}
            </BottomSheetTrigger>

            <BottomSheetContent className="pb-[calc(var(--projects-phone-safe-bottom)+16px)]">
              <div className="px-5 pt-6 pb-2">
                <BottomSheetTitle className="projects-page-title">
                  More
                </BottomSheetTitle>
                <BottomSheetDescription className="sr-only">
                  Every other place in Projects
                </BottomSheetDescription>
              </div>

              <nav
                aria-label="More destinations"
                data-slot="more-nav"
                className="flex flex-col gap-4 px-3"
              >
                {remaining.map((group) => (
                  <section
                    key={group.key}
                    aria-label={group.label}
                    className="flex flex-col gap-0.5"
                  >
                    {group.label ? (
                      <h2 className="text-small text-fg-muted px-3 pb-1 font-medium">
                        {group.label}
                      </h2>
                    ) : null}
                    {group.entries.map((entry) => (
                      <Link
                        key={entry.key}
                        href={entry.href}
                        aria-current={
                          isActiveProjectsPath(pathname, entry.href)
                            ? 'page'
                            : undefined
                        }
                        onClick={closeMore}
                        className={MORE_NAV_ROW_CLASS}
                      >
                        <NavIcon
                          icon={entry.icon}
                          className="size-5 shrink-0"
                        />
                        <span className="min-w-0 flex-1 truncate">
                          {entry.title}
                        </span>
                      </Link>
                    ))}
                  </section>
                ))}

                {showActivity ? (
                  <section
                    aria-label="Activity"
                    className="flex flex-col gap-0.5"
                  >
                    <h2 className="text-small text-fg-muted px-3 pb-1 font-medium">
                      Activity
                    </h2>
                    {showActivityTriage && triageCount !== null ? (
                      <Link
                        href="/triage"
                        aria-current={
                          isActiveProjectsPath(pathname, '/triage')
                            ? 'page'
                            : undefined
                        }
                        onClick={closeMore}
                        className={MORE_NAV_ROW_CLASS}
                      >
                        <NavIcon icon="triage" className="size-5 shrink-0" />
                        <span className="min-w-0 flex-1 truncate">Triage</span>
                        {triageCount > 0 ? (
                          <span
                            aria-label={`${triageCount} waiting`}
                            className="bg-bad text-on-tone text-caption rounded-pill flex h-5 min-w-5 shrink-0 items-center justify-center px-1.5 font-semibold tabular-nums"
                          >
                            {formatBadgeCount(triageCount)}
                          </span>
                        ) : null}
                      </Link>
                    ) : null}
                    {showActivityNotifications ? (
                      <Link
                        href="/notifications"
                        aria-current={
                          isActiveProjectsPath(pathname, '/notifications')
                            ? 'page'
                            : undefined
                        }
                        onClick={closeMore}
                        className={MORE_NAV_ROW_CLASS}
                      >
                        <NavIcon
                          icon="notifications"
                          className="size-5 shrink-0"
                        />
                        <span className="min-w-0 flex-1 truncate">
                          Notifications
                        </span>
                        {notificationCount > 0 ? (
                          <span
                            aria-label={`${notificationCount} unread`}
                            className="bg-bad text-on-tone text-caption rounded-pill flex h-5 min-w-5 shrink-0 items-center justify-center px-1.5 font-semibold tabular-nums"
                          >
                            {formatBadgeCount(notificationCount)}
                          </span>
                        ) : null}
                      </Link>
                    ) : null}
                  </section>
                ) : null}

                {chrome ? (
                  <div className="border-line border-t pt-3">
                    <AccountSheet
                      user={chrome.user}
                      userRole={chrome.userRole}
                      currentOrg={chrome.currentOrg}
                      orgs={chrome.orgs}
                      apps={chrome.apps}
                      showThemeSwitcher={chrome.uiFeatures.themeSwitcher}
                      showOrgSwitcher={chrome.uiFeatures.orgSwitcher}
                      showAppSwitcher={chrome.uiFeatures.appSwitcher}
                      notificationCount={notificationCount}
                      onNavigate={closeMore}
                      trigger={
                        <button
                          type="button"
                          aria-label="Open account"
                          className="hover:bg-hover focus-visible:outline-info rounded-control flex min-h-12 w-full items-center gap-3 px-3 py-2 text-left outline-none focus-visible:outline-2 focus-visible:outline-offset-2"
                        >
                          <Avatar className="size-8 after:border-0">
                            {chrome.user.avatar ? (
                              <AvatarImage src={chrome.user.avatar} alt="" />
                            ) : null}
                            <AvatarFallback className="bg-accent-solid text-on-accent text-small font-semibold">
                              {getInitials(chrome.user.name, chrome.user.email)}
                            </AvatarFallback>
                          </Avatar>
                          <span className="flex min-w-0 flex-1 flex-col">
                            <span className="text-body text-fg font-medium break-words">
                              {chrome.user.name || chrome.user.email}
                            </span>
                            <span className="text-small text-fg-muted break-all">
                              {chrome.user.email}
                            </span>
                          </span>
                        </button>
                      }
                    />
                  </div>
                ) : null}
              </nav>
            </BottomSheetContent>
          </BottomSheet>
        </nav>

        {showSearch ? (
          <PhoneSearch
            navigation={navigation}
            settingsEntries={settingsEntries}
            triageEnabled={triageCount !== null}
            createActions={createActions}
            quickCreateEnabled={quickCreateEnabled}
          />
        ) : null}
      </div>
    </>
  )
}
