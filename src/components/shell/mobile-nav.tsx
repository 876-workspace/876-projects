'use client'

import { useState, type ReactNode } from 'react'
import type { NavGroupDefinition } from '@876/projects/shared/core/access/index'
import { cn } from '../../lib/utils.js'
import type { AppSwitcherApp } from '@/components/ui/components/app-switcher'
import type { OrgSwitcherOrg } from '@/components/ui/components/org-switcher'
import { DropdownMenu, DropdownMenuTrigger } from '@/components/ui/components/dropdown-menu'
import { EllipsisHorizontalIcon } from '@/components/ui/icons'
import Link from 'next/link'
import { usePathname } from 'next/navigation'

import type { ProjectsUiFeatures } from '@/types/features'
import { request } from '@/lib/client/request'
import type { CreateAction } from '@/lib/auth/create-actions'
import { GlobalAdd } from './global-add.js'

import { isActiveProjectsPath } from '@/design-system/layout/nav-path'
import {
  ProjectsSheet,
  ProjectsSheetContent,
  ProjectsSheetTrigger,
} from '@/design-system/overlays/projects-sheet'
import {
  ProjectsMenuContent,
  ProjectsMenuItem,
} from '@/design-system/primitives/projects-menu'
import { NavIcon } from './nav-icons.js'

const mobileNavItemBase =
  'focus-visible:outline-info flex min-h-12 w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-[0.9375rem] leading-5 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2'
const mobileNavItemRest = 'text-fg hover:bg-surface-2 active:bg-surface-2'
const mobileNavItemActive = 'bg-primary text-primary-fg font-medium'

export function MobileNav({
  apps,
  currentOrg,
  navigation,
  orgs,
  uiFeatures,
  account,
  createActions,
}: {
  account?: ReactNode
  apps: AppSwitcherApp[]
  currentOrg: OrgSwitcherOrg
  navigation: NavGroupDefinition[]
  orgs: OrgSwitcherOrg[]
  uiFeatures: ProjectsUiFeatures
  createActions: CreateAction[]
}) {
  const pathname = usePathname()
  const [open, setOpen] = useState(false)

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

  return (
    <ProjectsSheet open={open} onOpenChange={setOpen}>
      <ProjectsSheetTrigger
        aria-label="Open navigation"
        className="text-fg-muted active:text-fg focus-visible:outline-info flex h-13 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-[1.35rem] text-[0.625rem] font-medium transition-[color,background-color,transform] focus-visible:outline-2 active:scale-[0.98]"
      >
        <EllipsisHorizontalIcon aria-hidden="true" className="size-6" />
        More
      </ProjectsSheetTrigger>

      <ProjectsSheetContent
        side="bottom"
        className="max-h-[85svh] gap-0 overflow-hidden rounded-t-2xl p-0 pb-[env(safe-area-inset-bottom)]"
      >
        <div className="border-line border-b px-4 py-4">
          <div className="flex items-center gap-3">
            <span
              aria-hidden="true"
              className="bg-primary text-primary-fg text-heading flex size-9 shrink-0 items-center justify-center rounded-xl font-semibold"
            >
              P
            </span>
            <span className="text-fg text-base leading-6 font-medium">
              Projects
            </span>
            {account ? (
              <div className="ml-auto flex items-center gap-1">{account}</div>
            ) : null}
          </div>
          <span className="sr-only">Projects navigation</span>
        </div>

        <nav
          aria-label="Projects navigation"
          className="min-h-0 flex-1 overflow-y-auto px-3 py-4"
        >
          <div className="flex flex-col gap-1">
            {navigation.map((group, groupIndex) => (
              <div key={group.key} className="flex flex-col gap-1">
                {groupIndex > 0 ? (
                  <div className="border-line my-2 border-t" />
                ) : null}
                {group.entries.map((item) => {
                  const active = isActiveProjectsPath(pathname, item.href)

                  return (
                    <Link
                      key={item.key}
                      href={item.href}
                      aria-current={active ? 'page' : undefined}
                      onClick={() => setOpen(false)}
                      className={cn(
                        mobileNavItemBase,
                        active ? mobileNavItemActive : mobileNavItemRest
                      )}
                    >
                      <span
                        className={cn(
                          'flex size-8 shrink-0 items-center justify-center rounded-lg',
                          active ? 'bg-white/15' : 'bg-surface-2'
                        )}
                      >
                        <NavIcon icon={item.icon} className="size-[1.125rem]" />
                      </span>
                      <span className="min-w-0 flex-1 truncate">
                        {item.title}
                      </span>
                    </Link>
                  )
                })}
              </div>
            ))}
          </div>
        </nav>

        {uiFeatures.orgSwitcher ||
        uiFeatures.globalAdd ||
        uiFeatures.appSwitcher ? (
          <div className="border-line border-t px-4 py-3">
            <div className="flex items-center gap-2">
              {uiFeatures.orgSwitcher && orgs.length > 1 ? (
                <DropdownMenu>
                  <DropdownMenuTrigger
                    aria-label={`Organization: ${currentOrg.name ?? 'Organization'}`}
                    className="border-line bg-surface text-fg focus-visible:outline-info text-caption flex h-8 max-w-48 items-center gap-2 rounded-[9px] border px-2.5 font-medium focus-visible:outline-2 focus-visible:outline-offset-2"
                  >
                    <span className="min-w-0 flex-1 truncate">
                      {currentOrg.name ?? 'Organization'}
                    </span>
                  </DropdownMenuTrigger>
                  <ProjectsMenuContent align="start" side="top">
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
                              current ? 'bg-good' : 'bg-fg-subtle'
                            )}
                          />
                          <span className="min-w-0 flex-1 truncate">
                            {org.name ?? 'Organization'}
                          </span>
                        </ProjectsMenuItem>
                      )
                    })}
                  </ProjectsMenuContent>
                </DropdownMenu>
              ) : null}
              <div className="ml-auto flex items-center gap-1.5">
                {uiFeatures.globalAdd ? (
                  <GlobalAdd actions={createActions} />
                ) : null}
                {uiFeatures.appSwitcher ? (
                  <DropdownMenu>
                    <DropdownMenuTrigger
                      aria-label="Switch app"
                      className="text-fg-muted hover:bg-surface-2 hover:text-fg focus-visible:outline-info flex size-8 items-center justify-center rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2"
                    >
                      <EllipsisHorizontalIcon
                        aria-hidden="true"
                        className="size-4"
                      />
                    </DropdownMenuTrigger>
                    <ProjectsMenuContent align="end" side="top">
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
              </div>
            </div>
          </div>
        ) : null}
      </ProjectsSheetContent>
    </ProjectsSheet>
  )
}
