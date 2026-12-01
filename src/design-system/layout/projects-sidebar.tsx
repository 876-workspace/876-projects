'use client'

import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useState, type ReactNode } from 'react'
import type { NavGroupDefinition } from '@876/projects/shared/core/access/index'
import { cn } from '../../lib/utils.js'
import {
  ArrowDownFromLine,
  Bell,
  LogOut,
  Moon,
  MoreHorizontalIcon,
  PanelLeftIcon,
  Sun,
} from '@/components/ui/icons'
import {
  DropdownMenu,
  DropdownMenuTrigger,
} from '@/components/ui/components/dropdown-menu'
import { useTheme } from '@/components/ui/components/theme'
import { ProjectsCommandMenu } from '@/design-system/overlays/projects-command-menu'
import { issuesClient } from '@/lib/client'
import type { ProjectsCommandItem } from '@/design-system/overlays/projects-command-menu'
import {
  navigationShortcut,
  shortcutLabel,
} from '@/features/projects/shortcuts/registry'
import { openQuickCreateIssue } from '@/lib/quick-create'
import type { OrgSwitcherOrg } from '@/components/ui/components/org-switcher'

import type { ProjectsUiFeatures } from '@/types/features'
import {
  ProjectsMenuContent,
  ProjectsMenuItem,
} from '@/design-system/primitives/projects-menu'
import { request } from '@/lib/client/request'
import { NavIcon } from '@/components/shell/nav-icons'

import { isActiveProjectsPath } from './nav-path.js'
import type { CreateAction } from '@/lib/auth/create-actions'

const SIDEBAR_STATE_COOKIE = 'sidebar_state'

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

function unreadLabel(count: number): string {
  return count > 0 ? `Notifications, ${count} unread` : 'Notifications'
}

async function searchIssueItems(
  query: string,
  signal: AbortSignal
): Promise<ProjectsCommandItem[]> {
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

export function ProjectsSidebar({
  navigation,
  user,
  currentOrg,
  orgs,
  uiFeatures,
  notificationCount = 0,
  triageCount = null,
  searchNavigation,
  createActions,
  quickCreateEnabled = false,
  defaultCollapsed = false,
  headerActions,
}: {
  navigation: NavGroupDefinition[]
  user: { name: string; email: string; avatar: string | null }
  currentOrg: OrgSwitcherOrg
  orgs: OrgSwitcherOrg[]
  uiFeatures: ProjectsUiFeatures
  notificationCount?: number
  /** Items awaiting triage across the user's Teams; null hides the Triage link. */
  triageCount?: number | null
  searchNavigation: Array<{ title: string; href: string }>
  createActions: CreateAction[]
  quickCreateEnabled?: boolean
  defaultCollapsed?: boolean
  headerActions?: ReactNode
}) {
  const pathname = usePathname()
  const router = useRouter()
  const { resolvedTheme, setTheme } = useTheme()
  const [collapsed, setCollapsed] = useState(defaultCollapsed)

  function setCollapsedState(next: boolean) {
    setCollapsed(next)
    try {
      document.cookie = `${SIDEBAR_STATE_COOKIE}=${next ? 'false' : 'true'}; path=/; max-age=31536000; SameSite=Lax`
    } catch {
      // Private browsing — the toggle still works for this page load.
    }
  }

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
    window.location.assign('/login')
  }

  const searchItems = [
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

  return (
    <aside
      aria-label="Projects sidebar"
      data-collapsed={collapsed || undefined}
      className="projects-sidebar h-full flex-col overflow-hidden px-3 pt-5 pb-3"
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
          className="focus-visible:outline-info flex min-w-0 flex-1 items-center gap-2.5 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          <span
            aria-hidden="true"
            className="bg-primary text-action-fg text-small flex size-7 shrink-0 items-center justify-center rounded-[8px] font-semibold"
          >
            P
          </span>
          {!collapsed ? (
            <span className="text-fg text-heading min-w-0 flex-1 truncate font-medium tracking-[-0.01em]">
              Projects
            </span>
          ) : null}
        </Link>
        <button
          type="button"
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          onClick={() => setCollapsedState(!collapsed)}
          className="border-line text-fg-muted hover:text-fg hover:border-line-strong focus-visible:outline-info flex size-7 shrink-0 items-center justify-center rounded-full border transition-colors focus-visible:outline-2 focus-visible:outline-offset-1"
        >
          <PanelLeftIcon aria-hidden="true" className="size-3.5" />
        </button>
      </div>

      {!collapsed ? headerActions : null}
      {!collapsed && uiFeatures.searchBar ? (
        <div className="mt-4">
          <ProjectsCommandMenu
            items={searchItems}
            onNavigate={(href) => router.push(href)}
            onSearch={searchIssueItems}
            placeholder="Search"
          />
        </div>
      ) : null}

      <nav
        aria-label="Projects navigation"
        className="projects-sidebar-nav mt-3 min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto"
      >
        <div className={cn('flex flex-col', collapsed && 'items-center')}>
          {navigation
            .filter((group) => group.entries.length > 0)
            .map((group, index) => (
              <div
                key={group.key}
                className={cn(
                  'flex w-full flex-col gap-0.5',
                  collapsed && 'items-center',
                  collapsed && index > 0 && 'border-line mt-2 border-t pt-2'
                )}
              >
                {!collapsed ? (
                  <p
                    className={cn(
                      'projects-nav-group-label',
                      index === 0 && 'pt-1'
                    )}
                  >
                    {group.label ?? prettyGroupLabel(group.key)}
                  </p>
                ) : null}
                {group.entries.map((item) => (
                  <Link
                    key={item.key}
                    href={item.href}
                    aria-label={item.title}
                    aria-current={
                      isActiveProjectsPath(pathname, item.href)
                        ? 'page'
                        : undefined
                    }
                    title={collapsed ? item.title : undefined}
                    className="projects-nav-item focus-visible:outline-info focus-visible:outline-2 focus-visible:outline-offset-1"
                  >
                    <NavIcon icon={item.icon} />
                    {!collapsed ? (
                      <span className="min-w-0 flex-1 truncate">
                        {item.title}
                      </span>
                    ) : null}
                  </Link>
                ))}
              </div>
            ))}
        </div>
      </nav>

      <div
        className={cn(
          'mt-3 flex flex-col gap-0.5',
          collapsed && 'items-center'
        )}
      >
        {triageCount !== null ? (
          <Link
            href="/triage"
            aria-label={triageCount > 0 ? `Triage, ${triageCount} waiting` : 'Triage'}
            title={collapsed ? 'Triage' : undefined}
            aria-current={
              isActiveProjectsPath(pathname, '/triage') ? 'page' : undefined
            }
            className="projects-nav-item focus-visible:outline-info focus-visible:outline-2 focus-visible:outline-offset-1"
          >
            <ArrowDownFromLine aria-hidden="true" />
            {!collapsed ? (
              <>
                <span className="min-w-0 flex-1 truncate">Triage</span>
                {triageCount > 0 ? (
                  <span data-slot="triage-badge" className="projects-nav-badge">
                    {displayCount(triageCount)}
                  </span>
                ) : null}
              </>
            ) : null}
          </Link>
        ) : null}
        <Link
          href="/notifications"
          aria-label={unreadLabel(notificationCount)}
          title={collapsed ? 'Notifications' : undefined}
          aria-current={
            isActiveProjectsPath(pathname, '/notifications')
              ? 'page'
              : undefined
          }
          className="projects-nav-item focus-visible:outline-info focus-visible:outline-2 focus-visible:outline-offset-1"
        >
          <span className="relative flex shrink-0">
            <Bell aria-hidden="true" />
            {collapsed && notificationCount > 0 ? (
              <span
                aria-hidden="true"
                className="bg-pink absolute -top-0.5 -right-0.5 size-2 rounded-full"
              />
            ) : null}
          </span>
          {!collapsed ? (
            <>
              <span className="min-w-0 flex-1 truncate">Notifications</span>
              {notificationCount > 0 ? (
                <span
                  data-slot="notification-badge"
                  className="projects-nav-badge"
                >
                  {displayCount(notificationCount)}
                </span>
              ) : null}
            </>
          ) : null}
        </Link>
      </div>

      <div className="border-line mt-3 border-t pt-3">
        <DropdownMenu>
          <DropdownMenuTrigger
            aria-label={`Account: ${user.name}`}
            className={cn(
              'hover:bg-hover focus-visible:outline-info rounded-control flex w-full items-center gap-2.5 transition-colors focus-visible:outline-2 focus-visible:outline-offset-1',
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
            {!collapsed ? (
              <>
                <span className="min-w-0 flex-1 text-left">
                  <span className="text-fg text-small block truncate leading-[18px] font-medium">
                    {user.name}
                  </span>
                  <span className="text-fg-muted text-caption block truncate leading-4">
                    {currentOrg.name ?? 'Organization'}
                    {orgRole ? ` · ${orgRole}` : ''}
                  </span>
                </span>
                <MoreHorizontalIcon
                  aria-hidden="true"
                  className="text-fg-muted size-4 shrink-0"
                />
              </>
            ) : null}
          </DropdownMenuTrigger>
          <ProjectsMenuContent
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
                    <ProjectsMenuItem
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
                        <span className="text-fg-muted text-caption">Current</span>
                      ) : null}
                    </ProjectsMenuItem>
                  )
                })}
                <div
                  aria-hidden="true"
                  className="border-line mx-2 my-1.5 border-t"
                />
              </>
            ) : null}
            <ProjectsMenuItem render={<Link href="/install" />}>
              <ArrowDownFromLine
                aria-hidden="true"
                className="text-fg-muted size-4"
              />
              Install app
            </ProjectsMenuItem>
            {uiFeatures.themeSwitcher ? (
              <ProjectsMenuItem
                onClick={() =>
                  setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')
                }
              >
                {resolvedTheme === 'dark' ? (
                  <Sun aria-hidden="true" className="text-fg-muted size-4" />
                ) : (
                  <Moon aria-hidden="true" className="text-fg-muted size-4" />
                )}
                {resolvedTheme === 'dark'
                  ? 'Switch to light theme'
                  : 'Switch to dark theme'}
              </ProjectsMenuItem>
            ) : null}
            <ProjectsMenuItem onClick={handleSignOut}>
              <LogOut aria-hidden="true" className="text-fg-muted size-4" />
              Sign out
            </ProjectsMenuItem>
          </ProjectsMenuContent>
        </DropdownMenu>
      </div>
    </aside>
  )
}
