'use client'

import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useRef, type CSSProperties, type ReactNode } from 'react'
import type { NavGroupDefinition } from '@876/projects/shared/core/access/index'

import { cn } from '@/lib/utils'
import {
  ArrowDownFromLine,
  ChevronDown,
  LogOut,
  Monitor,
  Moon,
  MoreHorizontalIcon,
  PanelLeftIcon,
  Sun,
} from '@/components/ui/icons'
import { useSidebar } from '@/components/ui/components/sidebar'
import { useTheme, type Theme } from '@/components/ui/components/theme'
import type { OrgSwitcherOrg } from '@/components/ui/components/org-switcher'
import {
  CommandMenu,
  type CommandMenuItem,
} from '@/components/patterns/command-menu'
import { issuesClient } from '@/lib/client'
import {
  navigationShortcut,
  shortcutLabel,
} from '@/features/projects/shortcuts/registry'
import { openQuickCreateIssue } from '@/lib/quick-create'
import type { ProjectsUiFeatures } from '@/types/features'
import { clearLastUsageSummaries } from '@/features/usage/last-usage-summary'
import { forgetPageBackground } from '@/components/ui/lib/page-background'
import { request } from '@/lib/client/request'
import type { CreateAction } from '@/lib/auth/create-actions'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/design-system/overlays/dropdown-menu'

import { isActiveProjectsPath } from './nav-active.js'
import { NavIcon } from './nav-icons.js'
import { WorkspaceIcon } from './workspace-icon.js'
import { arrangeSidebarNavigation } from './sidebar-navigation.js'
import { SidebarResizeHandle, useSidebarWidth } from './sidebar-resize.js'

/** Groups rendered without a heading, as in Linear's top and bottom rows. */
const UNTITLED_GROUPS: ReadonlySet<string> = new Set(['primary', 'settings'])

const THEME_OPTIONS: readonly {
  value: Theme
  label: string
  icon: typeof Sun
}[] = [
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
  { value: 'system', label: 'System', icon: Monitor },
]

function prettyGroupLabel(key: string): string {
  return key
    .split('-')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ')
}

function initialsFor(name: string, email: string): string {
  if (name) {
    return name
      .split(' ')
      .map((part) => part[0])
      .slice(0, 2)
      .join('')
      .toUpperCase()
  }
  return email[0]?.toUpperCase() ?? 'U'
}

async function searchIssueItems(
  query: string,
  signal: AbortSignal
): Promise<CommandMenuItem[]> {
  const result = await issuesClient.search({ q: query }, signal)
  return (result.data?.results ?? []).slice(0, 8).map((issue) => ({
    group: 'Issues',
    title: `${issue.identifier} ${issue.title}`,
    href: `/issues/${encodeURIComponent(issue.identifier)}`,
  }))
}

function displayCount(count: number): string {
  return count > 99 ? '99+' : String(count)
}

/**
 * Projects desktop sidebar built on Console's `AppShell` and sidebar tokens
 * (`sidebar.css`, `.ds-nav-item`, `.ds-nav-group-label`). `AppShell` owns the
 * expanded/collapsed state and cookie persistence; this renders Projects'
 * destinations, saved views, waiting counts, command search and account menu.
 */
export function Sidebar({
  navigation,
  user,
  currentOrg,
  orgs,
  uiFeatures,
  triageCount = null,
  searchNavigation,
  createActions,
  quickCreateEnabled = false,
  headerActions,
  favorites,
}: {
  navigation: NavGroupDefinition[]
  user: { name: string; email: string; avatar: string | null }
  currentOrg: OrgSwitcherOrg
  orgs: OrgSwitcherOrg[]
  uiFeatures: ProjectsUiFeatures
  /** Items awaiting triage across the user's Teams; null hides the Triage link. */
  triageCount?: number | null
  searchNavigation: Array<{ title: string; href: string }>
  createActions: CreateAction[]
  quickCreateEnabled?: boolean
  headerActions?: ReactNode
  favorites?: ReactNode
}) {
  const pathname = usePathname()
  const router = useRouter()
  const { theme, setTheme } = useTheme()
  const { state, toggleSidebar } = useSidebar()
  const expanded = state === 'expanded'
  const collapsed = !expanded
  const sidebarRef = useRef<HTMLElement>(null)
  const { width, setWidth, resizing, setResizing } = useSidebarWidth()

  async function handleSelectOrg(orgId: string) {
    if (orgId === currentOrg.id) return
    const result = await request<{ ok: boolean }>('/api/auth/switch-org', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ organizationId: orgId }),
    })
    if (result.error) {
      console.error('[projects.switch_org.failed]', result.error)
      return
    }
    window.location.assign('/')
  }

  async function handleSignOut() {
    await request<unknown>('/api/auth/logout', { method: 'POST' })
    clearLastUsageSummaries()
    forgetPageBackground()
    window.location.assign('/login')
  }

  const searchItems: CommandMenuItem[] = [
    ...searchNavigation.map((item) => ({
      group: 'Navigation',
      title: item.title,
      href: item.href,
      shortcut: navigationShortcut(item.href),
      keywords: [item.title.toLowerCase()],
    })),
    ...createActions.map((action) => ({
      group: 'Actions',
      title: `New ${action.label.toLowerCase()}`,
      href: action.href,
      keywords: ['create', 'add', 'new', action.label.toLowerCase()],
    })),
    ...(quickCreateEnabled
      ? [
          {
            group: 'Actions',
            title: 'New issue quickly',
            shortcut: shortcutLabel('create-issue'),
            onSelect: () => openQuickCreateIssue(),
            keywords: ['create', 'add', 'new', 'issue', 'quick'],
          },
        ]
      : []),
  ]

  const orgRole =
    currentOrg.role ?? orgs.find((org) => org.id === currentOrg.id)?.role

  const visibleGroups = arrangeSidebarNavigation(navigation)

  const renderEntries = (group: (typeof navigation)[number]) =>
    group.entries.map((item) => (
      <Link
        key={item.key}
        href={item.href}
        aria-label={item.title}
        aria-current={
          isActiveProjectsPath(pathname, item.href) ? 'page' : undefined
        }
        title={collapsed ? item.title : undefined}
        className={cn(
          'ds-nav-item min-w-0 whitespace-nowrap outline-none focus-visible:ring-2 focus-visible:ring-(--console-focus) aria-[current=page]:font-medium',
          collapsed && 'justify-center px-0'
        )}
      >
        <NavIcon icon={item.icon} />
        {expanded ? (
          <span className="min-w-0 flex-1 truncate">{item.title}</span>
        ) : null}
      </Link>
    ))

  const renderGroup = (group: (typeof navigation)[number], index: number) => {
    const label = group.label ?? prettyGroupLabel(group.key)
    const titled = !UNTITLED_GROUPS.has(group.key)
    const separated = collapsed && index > 0
    const groupClass = cn(
      'flex w-full flex-col gap-[var(--console-nav-gap)]',
      collapsed && 'items-center',
      separated && 'border-divider mt-2 border-t pt-2'
    )
    if (expanded && titled) {
      return (
        <details
          key={group.key}
          open
          role="group"
          aria-label={label}
          className={cn(groupClass, 'group/section mt-2')}
        >
          <summary className="ds-nav-group-label hover:text-fg flex cursor-pointer list-none items-center gap-1 outline-none [&::-webkit-details-marker]:hidden">
            {label}
            <ChevronDown
              aria-hidden="true"
              className="size-3 opacity-0 transition-transform group-not-open/section:-rotate-90 group-hover/section:opacity-100"
            />
          </summary>
          <div className="flex flex-col gap-[var(--console-nav-gap)]">
            {renderEntries(group)}
          </div>
        </details>
      )
    }
    return (
      <div
        key={group.key}
        role="group"
        aria-label={label}
        className={cn(groupClass, expanded && index > 0 && 'mt-2')}
      >
        {renderEntries(group)}
      </div>
    )
  }

  return (
    <aside
      ref={sidebarRef}
      aria-label="Projects sidebar"
      data-slot="sidebar"
      data-variant="sidebar"
      data-state={state}
      data-console-ds=""
      className={cn(
        'bg-frame text-fg relative hidden h-svh shrink-0 flex-col overflow-hidden md:flex',
        !resizing && 'transition-[width] duration-200 ease-linear',
        expanded
          ? 'w-[var(--console-sidebar-width)]'
          : 'w-[var(--console-sidebar-collapsed)]'
      )}
      style={
        expanded && width !== null
          ? ({ '--console-sidebar-width': `${width}px` } as CSSProperties)
          : undefined
      }
    >
      {expanded ? (
        <SidebarResizeHandle
          width={width}
          setWidth={setWidth}
          setResizing={setResizing}
          sidebarRef={sidebarRef}
        />
      ) : null}
      <div
        data-slot="sidebar-header"
        className="flex flex-col gap-3 p-[var(--console-sidebar-pad)] pb-2"
      >
        <div
          className={cn(
            'flex items-center gap-2',
            collapsed ? 'flex-col px-0' : 'px-1'
          )}
        >
          <Link
            href="/"
            aria-label="Projects home"
            className="flex min-w-0 flex-1 items-center gap-2.5 rounded-(--console-radius-control) outline-none focus-visible:ring-2 focus-visible:ring-(--console-focus)"
          >
            <span
              aria-hidden="true"
              className="bg-action text-action-fg shadow-action text-small flex size-7 shrink-0 items-center justify-center rounded-(--console-radius-sm) font-semibold"
            >
              P
            </span>
            {expanded ? (
              <span className="text-fg text-heading min-w-0 flex-1 truncate font-medium tracking-[-0.01em]">
                Projects
              </span>
            ) : null}
          </Link>
          <button
            type="button"
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-expanded={expanded}
            onClick={toggleSidebar}
            className="border-line-strong text-fg-muted hover:text-fg hover:bg-hover flex size-7 shrink-0 items-center justify-center rounded-full border transition-colors outline-none focus-visible:ring-2 focus-visible:ring-(--console-focus)"
          >
            <PanelLeftIcon aria-hidden="true" className="size-3.5" />
          </button>
        </div>

        {expanded ? headerActions : null}
        {expanded && uiFeatures.searchBar ? (
          <CommandMenu
            items={searchItems}
            onNavigate={(href) => router.push(href)}
            onSearch={searchIssueItems}
            placeholder="Search"
          />
        ) : null}
      </div>

      <nav
        aria-label="Projects navigation"
        className="ds-sidebar-scroll flex min-h-0 min-w-0 flex-1 flex-col gap-1 overflow-x-hidden overflow-y-auto px-[var(--console-sidebar-pad)] pb-3"
      >
        <div className={cn('flex flex-col', collapsed && 'items-center')}>
          {visibleGroups.map(renderGroup)}
          {expanded ? favorites : null}
        </div>
      </nav>

      <div
        data-slot="sidebar-footer"
        className="flex flex-col gap-2 p-[var(--console-sidebar-pad)] pt-2"
      >
        <div
          className={cn(
            'flex flex-col gap-[var(--console-nav-gap)]',
            collapsed && 'items-center'
          )}
        >
          {triageCount !== null ? (
            <Link
              href="/triage"
              aria-label={
                triageCount > 0 ? `Triage, ${triageCount} waiting` : 'Triage'
              }
              title={collapsed ? 'Triage' : undefined}
              aria-current={
                isActiveProjectsPath(pathname, '/triage') ? 'page' : undefined
              }
              className={cn(
                'ds-nav-item min-w-0 whitespace-nowrap outline-none focus-visible:ring-2 focus-visible:ring-(--console-focus) aria-[current=page]:font-medium',
                collapsed && 'justify-center px-0'
              )}
            >
              <ArrowDownFromLine aria-hidden="true" />
              {expanded ? (
                <>
                  <span className="min-w-0 flex-1 truncate">Triage</span>
                  {triageCount > 0 ? (
                    <span
                      data-slot="triage-badge"
                      className="bg-pink text-on-tone rounded-pill inline-flex h-[18px] min-w-[18px] shrink-0 items-center justify-center px-1.5 text-[10.5px] leading-none font-semibold tabular-nums"
                    >
                      {displayCount(triageCount)}
                    </span>
                  ) : null}
                </>
              ) : null}
            </Link>
          ) : null}
        </div>

        <div className="border-divider border-t pt-2">
          <DropdownMenu>
            <DropdownMenuTrigger
              aria-label={`Account: ${user.name}`}
              className={cn(
                'hover:bg-hover rounded-control flex w-full items-center gap-2.5 transition-colors outline-none focus-visible:ring-2 focus-visible:ring-(--console-focus)',
                collapsed ? 'justify-center px-0 py-1' : 'px-1.5 py-1.5'
              )}
            >
              <span
                aria-hidden="true"
                className="bg-secondary text-fg-body ring-raised outline-line text-caption flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-full font-semibold ring-2 outline-1"
              >
                {user.avatar ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={user.avatar}
                    alt=""
                    width={36}
                    height={36}
                    className="size-full object-cover"
                  />
                ) : (
                  initialsFor(user.name, user.email)
                )}
              </span>
              {expanded ? (
                <>
                  <span className="min-w-0 flex-1 text-left">
                    <span className="text-fg text-small block truncate leading-[18px] font-medium">
                      {user.name}
                    </span>
                    <span className="text-fg-muted text-caption flex items-center gap-1 leading-4">
                      {currentOrg.workspaceIcon && (
                        <WorkspaceIcon
                          icon={currentOrg.workspaceIcon}
                          name={currentOrg.name ?? 'Projects'}
                          className="size-3 shrink-0"
                        />
                      )}
                      <span className="truncate">
                        {currentOrg.name ?? 'Organization'}
                        {orgRole ? ` · ${orgRole}` : ''}
                      </span>
                    </span>
                  </span>
                  <MoreHorizontalIcon
                    aria-hidden="true"
                    className="text-fg-muted size-4 shrink-0"
                  />
                </>
              ) : null}
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align={collapsed ? 'start' : 'center'}
              side="top"
            >
              {uiFeatures.orgSwitcher && orgs.length > 1 ? (
                <>
                  <div
                    aria-hidden="true"
                    className="text-fg-muted text-caption px-2.5 pt-1 pb-1 font-medium"
                  >
                    Organization
                  </div>
                  {orgs.map((org) => {
                    const current = org.id === currentOrg.id
                    return (
                      <DropdownMenuItem
                        key={org.id}
                        onClick={() => handleSelectOrg(org.id)}
                      >
                        <span
                          aria-hidden="true"
                          className={cn(
                            'size-1.5 shrink-0 rounded-full',
                            current ? 'bg-good' : 'bg-fg-muted'
                          )}
                        />
                        <span className="min-w-0 flex-1 truncate">
                          {org.name ?? 'Organization'}
                        </span>
                        {current ? (
                          <span className="text-fg-muted text-caption">
                            Current
                          </span>
                        ) : null}
                      </DropdownMenuItem>
                    )
                  })}
                  <div
                    aria-hidden="true"
                    className="border-divider mx-2 my-1.5 border-t"
                  />
                </>
              ) : null}
              {uiFeatures.orgSwitcher ? (
                <DropdownMenuItem render={<Link href="/workspaces/new" />}>
                  Create workspace
                </DropdownMenuItem>
              ) : null}
              <DropdownMenuItem render={<Link href="/install" />}>
                <ArrowDownFromLine
                  aria-hidden="true"
                  className="text-fg-muted size-4"
                />
                Install app
              </DropdownMenuItem>
              {uiFeatures.themeSwitcher ? (
                <>
                  <div
                    aria-hidden="true"
                    className="border-divider mx-2 my-1.5 border-t"
                  />
                  <div
                    aria-hidden="true"
                    className="text-fg-muted text-caption px-2.5 pt-1 pb-1 font-medium"
                  >
                    Theme
                  </div>
                  <DropdownMenuRadioGroup
                    aria-label="Theme"
                    value={theme}
                    onValueChange={(value) => {
                      if (
                        value === 'light' ||
                        value === 'dark' ||
                        value === 'system'
                      )
                        setTheme(value)
                    }}
                  >
                    {THEME_OPTIONS.map(({ value, label, icon: Icon }) => (
                      <DropdownMenuRadioItem key={value} value={value}>
                        <Icon
                          aria-hidden="true"
                          className="text-fg-muted size-4"
                        />
                        {label}
                      </DropdownMenuRadioItem>
                    ))}
                  </DropdownMenuRadioGroup>
                  <div
                    aria-hidden="true"
                    className="border-divider mx-2 my-1.5 border-t"
                  />
                </>
              ) : null}
              <DropdownMenuItem onClick={handleSignOut}>
                <LogOut aria-hidden="true" className="text-fg-muted size-4" />
                Sign out
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </aside>
  )
}
