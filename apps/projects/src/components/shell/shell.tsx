import type { ReactNode } from 'react'
import { cookies } from 'next/headers'

import type { AppSwitcherApp } from '@876/ui/app-switcher'
import { NavProgress } from '@876/ui/nav-progress'
import type { OrgSwitcherOrg } from '@876/ui/org-switcher'
import type { SidebarUserMenuUser } from '@876/ui/sidebar-user-menu'
import { AnnouncementRegion } from '@876/ui/announcements'

import type { ProjectsUiFeatures } from '@/types/features'
import type { NavGroupDefinition } from '@876/core/access'
import { ProjectsFrame } from '@/design-system/layout/projects-frame'
import { ProjectsSidebar } from '@/design-system/layout/projects-sidebar'
import type { CreateAction } from '@/lib/auth/create-actions'

import type { SidebarTimerProject } from './sidebar-timer'
import { FloatingGlobalAdd } from './global-add'
import { MobileNav } from './mobile-nav'
import { TabBar } from './tab-bar'
import { TopbarSearch } from './topbar-search'
import { UserMenu } from './user-menu'

export async function Shell({
  children,
  user,
  currentOrg,
  orgs,
  apps,
  uiFeatures,
  navigation,
  notificationCount = 0,
  timerProjects = [],
  createActions,
}: {
  children: ReactNode
  user: SidebarUserMenuUser
  currentOrg: OrgSwitcherOrg
  orgs: OrgSwitcherOrg[]
  apps: AppSwitcherApp[]
  uiFeatures: ProjectsUiFeatures
  navigation: NavGroupDefinition[]
  notificationCount?: number
  timerProjects?: readonly SidebarTimerProject[]
  createActions: CreateAction[]
}) {
  const sidebarCookie = (await cookies()).get('sidebar_state')
  const defaultCollapsed = sidebarCookie
    ? sidebarCookie.value !== 'true'
    : false

  const searchNavigation = navigation.flatMap((group) =>
    group.entries.map(({ title, href }) => ({ title, href }))
  )

  return (
    <ProjectsFrame
      sidebar={
        <ProjectsSidebar
          navigation={navigation}
          user={user}
          currentOrg={currentOrg}
          orgs={orgs}
          apps={apps}
          uiFeatures={uiFeatures}
          notificationCount={notificationCount}
          timerProjects={timerProjects}
          searchNavigation={searchNavigation}
          createActions={createActions}
          defaultCollapsed={defaultCollapsed}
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
                        />
                      ) : null}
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
          {uiFeatures.globalAdd ? (
            <FloatingGlobalAdd actions={createActions} />
          ) : null}
        </>
      }
    >
      <NavProgress />
      <AnnouncementRegion />
      {children}
    </ProjectsFrame>
  )
}
