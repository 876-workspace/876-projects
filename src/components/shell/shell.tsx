import type { ReactNode } from 'react'
import { cookies } from 'next/headers'

import type { AppSwitcherApp } from '@/components/ui/components/app-switcher'
import { NavProgress } from '@/components/ui/components/nav-progress'
import type { OrgSwitcherOrg } from '@/components/ui/components/org-switcher'
import type { SidebarUserMenuUser } from '@/components/ui/components/sidebar-user-menu'
import { AnnouncementRegion } from '@/components/ui/announcements/index'

import type { ProjectsUiFeatures } from '@/types/features'
import type { NavGroupDefinition } from '@876/projects/shared/core/access/index'
import { ProjectsFrame } from '@/design-system/layout/projects-frame'
import { ProjectsSidebar } from '@/design-system/layout/projects-sidebar'
import { ProjectsShortcutsHost } from '@/features/projects/shortcuts/shortcuts-host'
import { QuickCreateIssueHost } from '@/features/projects/components/quick-create-issue'
import type { CreateAction } from '@/lib/auth/create-actions'
import { HostedExtensions } from '@/app-host/extensions'

import { FloatingGlobalAdd } from './global-add.js'
import { MobileNav } from './mobile-nav.js'
import { TabBar } from './tab-bar.js'
import { TopbarSearch } from './topbar-search.js'
import { UserMenu } from './user-menu.js'

export async function Shell({
  children,
  user,
  currentOrg,
  orgs,
  apps,
  uiFeatures,
  navigation,
  notificationCount = 0,
  triageCount = null,
  triageTeams = [],
  createActions,
  orgId,
  userId,
  canCreateIssue,
}: {
  children: ReactNode
  user: SidebarUserMenuUser
  currentOrg: OrgSwitcherOrg
  orgs: OrgSwitcherOrg[]
  apps: AppSwitcherApp[]
  uiFeatures: ProjectsUiFeatures
  navigation: NavGroupDefinition[]
  notificationCount?: number
  triageCount?: number | null
  /** Teams with triage on, offered by the command menu's Team switcher. */
  triageTeams?: Array<{ id: string; name: string }>
  createActions: CreateAction[]
  orgId: string
  userId: string
  canCreateIssue: boolean
}) {
  const sidebarCookie = (await cookies()).get('sidebar_state')
  const defaultCollapsed = sidebarCookie
    ? sidebarCookie.value !== 'true'
    : false

  const baseNavigation = navigation.flatMap((group) =>
    group.entries.map(({ title, href }) => ({ title, href }))
  )
  const searchNavigation = [
    ...baseNavigation,
    ...(triageCount !== null && !baseNavigation.some((i) => i.href === '/triage')
      ? [{ title: 'Triage', href: '/triage' }]
      : []),
    ...(triageTeams.length > 1
      ? triageTeams.map((team) => ({
          title: `Switch Team: ${team.name}`,
          href: `/triage?team=${encodeURIComponent(team.id)}`,
        }))
      : []),
  ]

  return (
    <ProjectsFrame
      sidebar={
        <ProjectsSidebar
          navigation={navigation}
          user={user}
          currentOrg={currentOrg}
          orgs={orgs}
          uiFeatures={uiFeatures}
          notificationCount={notificationCount}
          triageCount={triageCount}
          searchNavigation={searchNavigation}
          createActions={createActions}
          quickCreateEnabled={canCreateIssue}
          defaultCollapsed={defaultCollapsed}
          headerActions={
            <HostedExtensions location="workspace-header-actions" />
          }
        />
      }
      mobileBar={
        <>
          {/*
            The floating add button is feature-gated, so whether a page has a
            second way to add is only known here, at runtime. Marking the region
            lets the toolbar drop its own phone primary when the FAB is present
            and keep it when the flag is off, instead of every page guessing.
          */}
          <div data-has-fab={uiFeatures.globalAdd ? 'true' : undefined}>
            <TabBar
              navigation={navigation}
              more={
                <MobileNav
                  apps={apps}
                  currentOrg={currentOrg}
                  navigation={navigation}
                  orgs={orgs}
                  uiFeatures={uiFeatures}
                  createActions={createActions}
                  account={
                    <>
                      {uiFeatures.searchBar ? (
                        <TopbarSearch
                          navigation={searchNavigation}
                          quickActions={createActions}
                          quickCreateEnabled={canCreateIssue}
                        />
                      ) : null}
                      <HostedExtensions location="workspace-header-actions" />
                      <UserMenu
                        user={user}
                        showThemeSwitcher={uiFeatures.themeSwitcher}
                      />
                    </>
                  }
                />
              }
            />
          </div>
          <FloatingGlobalAdd
            actions={createActions}
            enabled={uiFeatures.globalAdd}
          />
        </>
      }
    >
      <NavProgress />
      <AnnouncementRegion />
      <ProjectsShortcutsHost triageEnabled={triageCount !== null} />
      <QuickCreateIssueHost
        orgId={orgId}
        userId={userId}
        enabled={canCreateIssue}
      />
      {children}
    </ProjectsFrame>
  )
}
