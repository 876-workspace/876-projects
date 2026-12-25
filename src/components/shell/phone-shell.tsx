'use client'

import type {
  NavEntry,
  NavGroupDefinition,
} from '@876/projects/shared/core/access/index'
import {
  createElement,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { usePathname } from 'next/navigation'

import { ExclamationCircleIcon, Folder, PlusIcon } from '@/components/ui/icons'
import {
  PhoneActionsAnchor,
  usePublishPhoneActions,
} from '@/design-system/adaptive/actions/phone-actions'
import type { PageAction } from '@/design-system/adaptive/actions/types'
import {
  MoreNavigation,
  MoreOverlay,
  type MoreGroup,
} from '@/design-system/adaptive/shell/more-navigation'
import {
  PageChrome,
  usePageChrome,
} from '@/design-system/adaptive/shell/page-chrome'
import {
  PhoneDock,
  type PhoneDockTab,
} from '@/design-system/adaptive/shell/phone-dock'
import { PhoneTopBar } from '@/design-system/adaptive/shell/phone-top-bar'
import { resolveProjectsTopBar } from '@/design-system/adaptive/shell/projects-top-bars'
import { TOP_BAR_CONFIGS } from '@/design-system/adaptive/shell/top-bar-config'
import { syncListRestoreOwner } from '@/design-system/adaptive/resource-list/use-list-restore'
import { GroupedListRow } from '@/design-system/navigation/grouped-list'
import { OPEN_ISSUE_TIMER } from '@/features/time/components/issue-timer-trigger'
import type { CreateAction } from '@/lib/auth/create-actions'
import { cn } from '@/lib/utils'

import {
  getInitials,
  MoreAccountRows,
  MoreSignOutRow,
} from './account-sheet.js'
import { isActiveProjectsPath } from './nav-active.js'
import { NavIcon } from './nav-icons.js'
import { PhoneSearch } from './phone-search.js'
import { useShellChrome } from './shell-chrome.js'
import { ThemeToggle } from './theme-toggle.js'

/** Maximum primary destinations in the dock before More. */
const MAX_PRIMARY_TABS = 4

/**
 * Projects' own main destinations in dock order. Every other reachable
 * destination lives in More.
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

/**
 * Icons are created once, at module scope, so the descriptors stay plain data
 * (the phone actions registry compares them as JSON; an element created during
 * render carries its owner).
 */
const CREATE_ACTION_ICONS: Record<string, ReturnType<typeof createElement>> = {
  '/issues/new': createElement(ExclamationCircleIcon, { 'aria-hidden': true }),
  '/projects/new': createElement(Folder, { 'aria-hidden': true }),
}
const DEFAULT_CREATE_ICON = createElement(PlusIcon, { 'aria-hidden': true })

function prettyGroupLabel(key: string): string {
  return key
    .split('-')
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
  /** Remaining destinations, grouped for More. */
  remaining: NavGroupDefinition[]
}

/**
 * Splits Projects' permission-filtered navigation into up to four primary dock
 * tabs (preferring Home, My Work, Projects, Issues) and the remaining groups
 * for More.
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

/**
 * The shell's create actions for the top bar, which replace the floating
 * global add: the first destination is the primary (+), the rest sit in the
 * `⋯` menu. The list is already filtered for the caller on the server.
 */
export function shellCreateActions(
  actions: readonly CreateAction[]
): PageAction[] {
  return actions.map((action, index) => ({
    id: `shell.create.${action.href}`,
    kind: 'link',
    href: action.href,
    label: `New ${action.label.toLowerCase()}`,
    icon: CREATE_ACTION_ICONS[action.href] ?? DEFAULT_CREATE_ICON,
    placement: index === 0 ? 'primary' : 'overflow',
    group: 'create',
  }))
}

/**
 * More's activity destinations that the navigation does not already hold:
 * Triage (when a team has it on) and Notifications, each with its count.
 */
export function activityGroup({
  navigation,
  pathname,
  notificationCount,
  triageCount,
}: {
  navigation: readonly NavGroupDefinition[]
  pathname: string
  notificationCount: number
  triageCount: number | null
}): MoreGroup | null {
  const hrefs = new Set(
    navigation.flatMap((group) => group.entries.map((entry) => entry.href))
  )
  const entries: MoreGroup['entries'][number][] = []
  if (triageCount !== null && !hrefs.has('/triage'))
    entries.push({
      key: 'triage',
      href: '/triage',
      title: triageCount > 0 ? `Triage (${triageCount})` : 'Triage',
      icon: <NavIcon icon="triage" className="size-full" />,
      current: isActiveProjectsPath(pathname, '/triage'),
    })
  if (!hrefs.has('/notifications'))
    entries.push({
      key: 'notifications',
      href: '/notifications',
      title:
        notificationCount > 0
          ? `Notifications (${notificationCount})`
          : 'Notifications',
      icon: <NavIcon icon="notifications" className="size-full" />,
      current: isActiveProjectsPath(pathname, '/notifications'),
    })
  return entries.length > 0
    ? { key: 'activity', label: 'Activity', entries }
    : null
}

/**
 * What the shell itself puts in the top bar: the create actions, published
 * outermost so a page's own actions replace them, and the status slot. The
 * usage ring shows on configurations that show status; the timer shows on
 * every one, so a running timer is never out of sight and the trigger on an
 * Issue always has a listener. A page's own status wins.
 */
function ShellTopBarDefaults({
  actions,
  status,
  timer,
}: {
  actions: readonly PageAction[]
  status: ReactNode
  timer: ReactNode
}) {
  const anchor = useRef<HTMLSpanElement>(null)
  usePublishPhoneActions(actions.length > 0 ? actions : null, { anchor })
  const pathname = usePathname() ?? '/'
  const chrome = usePageChrome()
  const config = chrome.config ?? resolveProjectsTopBar(pathname).config
  const ring = TOP_BAR_CONFIGS[config].status ? status : null
  // The same node until its parts change: this component also reads the
  // chrome, so a new node on each render would declare forever.
  const items = useMemo(
    () =>
      ring || timer ? (
        <>
          {ring}
          {timer}
        </>
      ) : undefined,
    [ring, timer]
  )
  return (
    <>
      <PhoneActionsAnchor ref={anchor} />
      <PageChrome status={items} />
    </>
  )
}

/**
 * The Projects phone shell on the adaptive layer (plan D08, Console D05, D08,
 * D13): the one top bar, the dock with Search beside it, and More as a sheet
 * with the account rows. It renders at the top of the page column, before the
 * page, so the top bar's reserve sits in the page flow; everything else is
 * fixed. Compact only.
 */
export function PhoneShell({
  navigation,
  badges = {},
  settingsEntries = [],
  createActions = [],
  globalAdd = false,
  quickCreateEnabled = false,
  showSearch = true,
  status = null,
  timer = null,
}: {
  navigation: readonly NavGroupDefinition[]
  /** Optional counts of waiting items by entry key, shown as a badge. */
  badges?: Readonly<Record<string, number | undefined>>
  /** Reachable settings pages offered inside PhoneSearch. */
  settingsEntries?: readonly {
    label: string
    href: string
    icon: string
    keywords?: string[]
  }[]
  createActions?: readonly CreateAction[]
  /** The global add feature: the shell's create actions in the top bar. */
  globalAdd?: boolean
  quickCreateEnabled?: boolean
  showSearch?: boolean
  /** The top bar's status slot, such as the usage ring. */
  status?: ReactNode
  /** The time tracker, for a person who may track time. */
  timer?: ReactNode
}) {
  const pathname = usePathname() ?? '/'
  const chrome = useShellChrome()
  const [moreOpen, setMoreOpen] = useState(false)

  // Lists kept for going back belong to one person in one organization.
  const viewer = chrome?.viewer
  const owner = viewer ? JSON.stringify([viewer.orgId, viewer.userId]) : null
  useEffect(() => syncListRestoreOwner(owner), [owner])

  const notificationCount = chrome?.notificationCount ?? 0
  const triageCount = chrome?.triageCount ?? null

  const { tabs, remaining } = splitDockEntries(navigation)
  const activeTab = tabs.find((tab) => isActiveProjectsPath(pathname, tab.href))

  const dockTabs: PhoneDockTab[] = tabs.map((entry) => ({
    key: entry.key,
    href: entry.href,
    label: dockLabel(entry),
    title: entry.title,
    icon: <NavIcon icon={entry.icon} className="size-6 shrink-0" />,
    badge: badges[entry.key],
    current: entry === activeTab,
  }))
  const activity = activityGroup({
    navigation,
    pathname,
    notificationCount,
    triageCount,
  })
  const moreGroups: MoreGroup[] = [
    ...remaining.map((group) => ({
      key: group.key,
      label: group.label,
      entries: group.entries.map((entry) => ({
        key: entry.key,
        href: entry.href,
        title: entry.title,
        icon: (
          <NavIcon
            icon={entry.icon}
            className={cn('size-full', entry.colorClassName)}
          />
        ),
        current: isActiveProjectsPath(pathname, entry.href),
      })),
    })),
    ...(activity ? [activity] : []),
  ]

  return (
    <>
      <ShellTopBarDefaults
        actions={globalAdd ? shellCreateActions(createActions) : []}
        status={status}
        timer={timer}
      />
      <PhoneTopBar defaults={resolveProjectsTopBar(pathname)} />

      <PhoneDock
        tabs={dockTabs}
        moreOpen={moreOpen}
        moreCurrent={!activeTab}
        onMore={() => setMoreOpen(true)}
        search={
          showSearch ? (
            <PhoneSearch
              navigation={navigation}
              settingsEntries={settingsEntries}
              triageEnabled={triageCount !== null}
              createActions={createActions}
              quickCreateEnabled={quickCreateEnabled}
            />
          ) : null
        }
      />

      <MoreOverlay open={moreOpen} onOpenChange={setMoreOpen}>
        <MoreNavigation
          groups={moreGroups}
          account={
            chrome
              ? {
                  name: chrome.user.name,
                  email: chrome.user.email,
                  avatar: chrome.user.avatar ?? null,
                  initials: getInitials(chrome.user.name, chrome.user.email),
                }
              : null
          }
          appearance={
            chrome?.uiFeatures.themeSwitcher ? (
              <li className="p-2">
                <ThemeToggle showIcons={false} />
              </li>
            ) : null
          }
          accountRows={
            chrome ? (
              <>
                {timer ? (
                  // The sheet it opens takes More's place.
                  <GroupedListRow
                    icon={<NavIcon icon="time" className="size-full" />}
                    title="Time tracker"
                    chevron={false}
                    onClick={() =>
                      window.dispatchEvent(new CustomEvent(OPEN_ISSUE_TIMER))
                    }
                  />
                ) : null}
                <MoreAccountRows
                  currentOrg={chrome.currentOrg}
                  orgs={chrome.orgs}
                  apps={chrome.apps}
                  showOrgSwitcher={chrome.uiFeatures.orgSwitcher}
                  showAppSwitcher={chrome.uiFeatures.appSwitcher}
                  onNavigate={() => setMoreOpen(false)}
                />
              </>
            ) : null
          }
          signOut={chrome ? <MoreSignOutRow /> : null}
          onNavigate={() => setMoreOpen(false)}
        />
      </MoreOverlay>
    </>
  )
}
