'use client'

import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useState } from 'react'
import type { NavGroupDefinition } from '@876/core/access'
import { cn } from '@876/core/utils'
import type { AppSwitcherApp } from '@876/ui/app-switcher'
import {
  ArrowDownFromLine,
  Bell,
  ChevronLeft,
  ChevronRight,
  ChevronsUpDown,
  LayoutGrid,
  LogOut,
  Moon,
  Plus,
  Sun,
} from '@876/ui/icons'
import { DropdownMenu, DropdownMenuTrigger } from '@876/ui/dropdown-menu'
import { TopbarSearch } from '@876/ui/topbar-search'
import { useTheme } from '@876/ui/theme'
import type { OrgSwitcherOrg } from '@876/ui/org-switcher'

import type { ProjectsUiFeatures } from '@/types/features'
import {
  ProjectsMenuContent,
  ProjectsMenuItem,
} from '@/design-system/primitives/projects-menu'
import { request } from '@/lib/client/request'
import { NavIcon } from '@/components/shell/nav-icons'
import {
  SidebarTimer,
  type SidebarTimerProject,
} from '@/components/shell/sidebar-timer'

import { isActiveProjectsPath } from './nav-path'

const CREATE_ACTIONS = [
  { label: 'Issue', href: '/issues/new' },
  { label: 'Project', href: '/projects/new' },
]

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

function displayCount(count: number): string {
  return count > 99 ? '99+' : String(count)
}

export function ProjectsSidebar({
  navigation,
  user,
  currentOrg,
  orgs,
  apps,
  uiFeatures,
  notificationCount = 0,
  timerProjects = [],
  searchNavigation,
  defaultCollapsed = false,
}: {
  navigation: NavGroupDefinition[]
  user: { name: string; email: string; avatar: string | null }
  currentOrg: OrgSwitcherOrg
  orgs: OrgSwitcherOrg[]
  apps: AppSwitcherApp[]
  uiFeatures: ProjectsUiFeatures
  notificationCount?: number
  timerProjects?: readonly SidebarTimerProject[]
  searchNavigation: Array<{ title: string; href: string }>
  defaultCollapsed?: boolean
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
      keywords: [item.title.toLowerCase()],
    })),
    ...CREATE_ACTIONS.map((action) => ({
      group: 'Actions',
      title: `New ${action.label.toLowerCase()}`,
      href: action.href,
      keywords: ['create', 'add', 'new', action.label.toLowerCase()],
    })),
  ]

  const orgRole =
    currentOrg.role ?? orgs.find((org) => org.id === currentOrg.id)?.role

  return (
    <aside
      aria-label="Projects sidebar"
      data-collapsed={collapsed || undefined}
      className="projects-sidebar h-full w-full flex-col overflow-hidden px-2 py-3"
    >
      <div className="flex items-center gap-2 px-1.5">
        <Link
          href="/"
          aria-label="Projects home"
          className="focus-visible:outline-info flex min-w-0 flex-1 items-center gap-2 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          <span
            aria-hidden="true"
            className="bg-primary text-primary-fg flex size-7 shrink-0 items-center justify-center rounded-lg text-[13px] font-semibold"
          >
            P
          </span>
          {!collapsed ? (
            <span className="text-fg min-w-0 flex-1 truncate text-[13px] font-medium tracking-tight">
              Projects
            </span>
          ) : null}
        </Link>
        <button
          type="button"
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          onClick={() => setCollapsedState(!collapsed)}
          className="text-fg-muted hover:bg-fg/[0.06] hover:text-fg focus-visible:outline-info flex size-6 shrink-0 items-center justify-center rounded-md transition-colors focus-visible:outline-2 focus-visible:outline-offset-1"
        >
          {collapsed ? (
            <ChevronRight aria-hidden="true" className="size-3.5" />
          ) : (
            <ChevronLeft aria-hidden="true" className="size-3.5" />
          )}
        </button>
      </div>

      {!collapsed && uiFeatures.searchBar ? (
        <div className="mt-2.5 px-0.5">
          <TopbarSearch
            items={searchItems}
            onNavigate={(href) => router.push(href)}
            placeholder="Search"
            className="border-line bg-surface-2 text-fg-muted flex h-[30px] w-full rounded-[9px] border text-xs shadow-none"
          />
        </div>
      ) : null}

      <nav
        aria-label="Projects navigation"
        className="mt-2 min-h-0 flex-1 overflow-y-auto"
      >
        <div
          className={cn('flex flex-col gap-0.5', collapsed && 'items-center')}
        >
          {navigation.map((group, groupIndex) => (
            <div key={group.key} className="flex w-full flex-col gap-0.5">
              {!collapsed && groupIndex > 0 ? (
                <p className="text-fg-muted px-2.5 pt-3 pb-1 text-[11px] font-medium">
                  {group.label ?? prettyGroupLabel(group.key)}
                </p>
              ) : null}
              {group.entries.map((item) => {
                const active = isActiveProjectsPath(pathname, item.href)
                return (
                  <Link
                    key={item.key}
                    href={item.href}
                    aria-label={item.title}
                    aria-current={active ? 'page' : undefined}
                    title={collapsed ? item.title : undefined}
                    className={cn(
                      'focus-visible:outline-info group flex h-8 items-center gap-2 rounded-lg text-[12.5px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-1',
                      collapsed ? 'w-8 justify-center px-0' : 'w-full px-2.5',
                      active
                        ? 'bg-primary text-primary-fg font-medium'
                        : 'text-fg/80 hover:bg-fg/[0.05] hover:text-fg'
                    )}
                  >
                    <NavIcon
                      icon={item.icon}
                      className="size-[15px] shrink-0"
                    />
                    {!collapsed ? (
                      <span className="min-w-0 flex-1 truncate">
                        {item.title}
                      </span>
                    ) : null}
                  </Link>
                )
              })}
            </div>
          ))}
        </div>
      </nav>

      <div className="flex flex-col gap-0.5">
        <Link
          href="/notifications"
          aria-label={unreadLabel(notificationCount)}
          title={collapsed ? 'Notifications' : undefined}
          aria-current={
            isActiveProjectsPath(pathname, '/notifications')
              ? 'page'
              : undefined
          }
          className={cn(
            'focus-visible:outline-info flex h-8 items-center gap-2 rounded-lg text-[12.5px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-1',
            collapsed ? 'w-8 justify-center px-0' : 'w-full px-2.5',
            isActiveProjectsPath(pathname, '/notifications')
              ? 'bg-primary text-primary-fg font-medium'
              : 'text-fg/80 hover:bg-fg/[0.05] hover:text-fg'
          )}
        >
          <span className="relative shrink-0">
            <Bell aria-hidden="true" className="size-[15px]" />
            {collapsed && notificationCount > 0 ? (
              <span
                aria-hidden="true"
                className="bg-bad absolute -top-0.5 -right-0.5 size-2 rounded-full"
              />
            ) : null}
          </span>
          {!collapsed ? (
            <>
              <span className="min-w-0 flex-1 truncate">Notifications</span>
              {notificationCount > 0 ? (
                <span
                  data-slot="notification-badge"
                  className="bg-primary text-primary-fg flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full px-1 text-[10px] font-semibold tabular-nums"
                >
                  {displayCount(notificationCount)}
                </span>
              ) : null}
            </>
          ) : null}
        </Link>
      </div>

      {!collapsed && timerProjects.length > 0 ? (
        <div className="mt-1">
          <SidebarTimer projects={timerProjects} />
        </div>
      ) : null}

      <div className="border-line mt-2 border-t pt-2">
        {!collapsed ? (
          <div className="flex items-center gap-1 px-1 pb-1.5">
            {uiFeatures.appSwitcher ? (
              <DropdownMenu>
                <DropdownMenuTrigger
                  aria-label="Switch app"
                  className="text-fg-muted hover:bg-fg/[0.06] hover:text-fg focus-visible:outline-info flex size-7 items-center justify-center rounded-lg transition-colors focus-visible:outline-2 focus-visible:outline-offset-1"
                >
                  <LayoutGrid aria-hidden="true" className="size-4" />
                </DropdownMenuTrigger>
                <ProjectsMenuContent
                  align="start"
                  side="top"
                >
                  {apps.map((app) => (
                    <ProjectsMenuItem
                      key={app.url}
                      render={<Link href={app.url} />}
                    >
                      <span className="flex min-w-0 flex-1 items-center gap-2.5">
                        <span
                          aria-hidden="true"
                          className="bg-surface-2 text-fg-muted flex size-6 shrink-0 items-center justify-center rounded-md text-[10px] font-semibold"
                        >
                          {app.initials ?? app.name.slice(0, 2)}
                        </span>
                        <span className="min-w-0 flex-1 truncate">
                          {app.name}
                        </span>
                        {app.current ? (
                          <span
                            aria-label="Current app"
                            className="bg-good size-1.5 shrink-0 rounded-full"
                          />
                        ) : null}
                      </span>
                    </ProjectsMenuItem>
                  ))}
                </ProjectsMenuContent>
              </DropdownMenu>
            ) : null}
            {uiFeatures.themeSwitcher ? (
              <button
                type="button"
                aria-label={
                  resolvedTheme === 'dark'
                    ? 'Switch to light theme'
                    : 'Switch to dark theme'
                }
                onClick={() =>
                  setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')
                }
                className="text-fg-muted hover:bg-fg/[0.06] hover:text-fg focus-visible:outline-info flex size-7 items-center justify-center rounded-lg transition-colors focus-visible:outline-2 focus-visible:outline-offset-1"
              >
                {resolvedTheme === 'dark' ? (
                  <Sun aria-hidden="true" className="size-4" />
                ) : (
                  <Moon aria-hidden="true" className="size-4" />
                )}
              </button>
            ) : null}
            {uiFeatures.globalAdd ? (
              <DropdownMenu>
                <DropdownMenuTrigger
                  aria-label="Create new"
                  className="text-fg-muted hover:bg-fg/[0.06] hover:text-fg focus-visible:outline-info flex size-7 items-center justify-center rounded-lg transition-colors focus-visible:outline-2 focus-visible:outline-offset-1"
                >
                  <Plus aria-hidden="true" className="size-4" />
                </DropdownMenuTrigger>
                <ProjectsMenuContent
                  align="start"
                  side="top"
                >
                  {CREATE_ACTIONS.map((action) => (
                    <ProjectsMenuItem
                      key={action.href}
                      render={<Link href={action.href} />}
                    >
                      {action.label}
                    </ProjectsMenuItem>
                  ))}
                </ProjectsMenuContent>
              </DropdownMenu>
            ) : null}
          </div>
        ) : null}

        <DropdownMenu>
          <DropdownMenuTrigger
            aria-label={`Account: ${user.name}`}
            className={cn(
              'hover:bg-fg/[0.05] focus-visible:outline-info flex w-full items-center gap-2 rounded-lg transition-colors focus-visible:outline-2 focus-visible:outline-offset-1',
              collapsed ? 'justify-center px-0 py-1' : 'px-1.5 py-1.5'
            )}
          >
            <span
              aria-hidden="true"
              className="bg-surface-2 text-fg-muted flex size-7 shrink-0 items-center justify-center overflow-hidden rounded-full text-[11px] font-semibold"
            >
              {user.avatar ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={user.avatar}
                  alt=""
                  width={28}
                  height={28}
                  className="size-full object-cover"
                />
              ) : (
                initialsFor(user.name, user.email)
              )}
            </span>
            {!collapsed ? (
              <>
                <span className="min-w-0 flex-1 text-left">
                  <span className="text-fg block truncate text-[12.5px] leading-4 font-medium">
                    {user.name}
                  </span>
                  <span className="text-fg-muted block truncate text-[11px] leading-4">
                    {currentOrg.name ?? 'Organization'}
                    {orgRole ? ` · ${orgRole}` : ''}
                  </span>
                </span>
                <ChevronsUpDown
                  aria-hidden="true"
                  className="text-fg-subtle size-3.5 shrink-0"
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
                  className="text-fg-muted px-2.5 pt-1 pb-1 text-[11px] font-medium"
                >
                  Organization
                </div>
                {orgs.map((org) => {
                  const current = org.id === currentOrg.id
                  return (
                    <ProjectsMenuItem
                      key={org.id}
                      onSelect={() => handleSelectOrg(org.id)}
                    >
                      <span
                        aria-hidden="true"
                        className={cn(
                          'size-1.5 shrink-0 rounded-full',
                          current ? 'bg-good' : 'bg-fg-subtle'
                        )}
                      />
                      <span className="min-w-0 flex-1 truncate">
                        {org.name ?? 'Organization'}
                      </span>
                      {current ? (
                        <span className="text-fg-muted text-[11px]">
                          Current
                        </span>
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
            <ProjectsMenuItem
              render={<Link href="/install" />}
            >
              <ArrowDownFromLine
                aria-hidden="true"
                className="text-fg-muted size-4"
              />
              Install app
            </ProjectsMenuItem>
            <ProjectsMenuItem
              onSelect={handleSignOut}
            >
              <LogOut aria-hidden="true" className="text-fg-muted size-4" />
              Sign out
            </ProjectsMenuItem>
          </ProjectsMenuContent>
        </DropdownMenu>
      </div>
    </aside>
  )
}
