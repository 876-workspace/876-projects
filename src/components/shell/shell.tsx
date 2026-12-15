import { DEFAULT_INTERACTION_PREFERENCES } from '@876/projects/preferences'
import { InteractionPreferencesProvider } from '@/features/projects/shortcuts/interaction-preferences'
import { readInteractionPreferences } from '@/lib/personalization/interaction-preferences'
import { readPersonalTheme } from '@/lib/personalization/personal-theme'
import { PersonalThemeBridge } from './personal-theme-bridge.js'
import { Suspense, type ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { cookies } from 'next/headers'

import type { AppSwitcherApp } from '@/components/ui/components/app-switcher'
import { NavProgress } from '@/components/ui/components/nav-progress'
import type { OrgSwitcherOrg } from '@/components/ui/components/org-switcher'
import type { SidebarUserMenuUser } from '@/components/ui/components/sidebar-user-menu'
import { WorkspaceAnnouncementRegion } from './workspace-announcement-region.js'

import type { ProjectsUiFeatures } from '@/types/features'
import type { NavGroupDefinition } from '@876/projects/shared/core/access/index'
import {
  AppShell,
  AppShellBody,
  AppShellContent,
  AppShellMain,
  AppShellSidebarArea,
} from '@/design-system/layout/app-shell'
import { CONSOLE_SIDEBAR_COOKIE } from '@/design-system/layout/sidebar-cookie'
import { ProjectsShortcutsHost } from '@/features/projects/shortcuts/shortcuts-host'
import { IssueFavoritesSidebar } from '@/features/projects/components/issue-favorites-data'
import { QuickCreateIssueHost } from '@/features/projects/components/quick-create-issue'
import type { CreateAction } from '@/lib/auth/create-actions'
import { UsageControl } from '@/features/usage/usage-control'
import { usageRingVisible } from '@/features/usage/usage-visibility'
import { GlobalTimer } from '@/features/time/components/global-timer'
import { HostedExtensions } from '@/app-host/extensions'

import { FloatingGlobalAdd } from './global-add.js'
import { MobileDock } from './mobile-dock.js'
import { ShellChromeProvider } from './shell-chrome.js'
import { Sidebar } from './sidebar.js'

export type ShellSettingsEntry = {
  label: string
  href: string
  icon: string
  keywords?: string[]
}

export async function Shell({
  children,
  user,
  userRole = null,
  currentOrg,
  orgs,
  apps,
  uiFeatures,
  navigation,
  settingsEntries = [],
  notificationCount = 0,
  triageCount = null,
  triageTeams = [],
  createActions,
  orgId,
  userId,
  canCreateIssue,
  canTrackTime = false,
  canReadIssues = false,
}: {
  children: ReactNode
  user: SidebarUserMenuUser
  userRole?: string | null
  currentOrg: OrgSwitcherOrg
  orgs: OrgSwitcherOrg[]
  apps: AppSwitcherApp[]
  uiFeatures: ProjectsUiFeatures
  navigation: NavGroupDefinition[]
  /** Reachable settings sub-pages offered in phone search. */
  settingsEntries?: readonly ShellSettingsEntry[]
  notificationCount?: number
  triageCount?: number | null
  /** Teams with triage on, offered by the command menu's Team switcher. */
  triageTeams?: Array<{ id: string; name: string }>
  createActions: CreateAction[]
  orgId: string
  userId: string
  canCreateIssue: boolean
  canTrackTime?: boolean
  canReadIssues?: boolean
}) {
  const [cookieStore, personalInteraction, storedTheme] = await Promise.all([
    cookies(),
    readInteractionPreferences(orgId, userId).catch(() => null),
    readPersonalTheme(orgId, userId).catch(() => null),
  ])
  const interaction =
    personalInteraction?.data?.settings ?? DEFAULT_INTERACTION_PREFERENCES
  const sidebarCookie =
    cookieStore.get(CONSOLE_SIDEBAR_COOKIE) ?? cookieStore.get('sidebar_state')
  const defaultSidebarOpen = sidebarCookie
    ? sidebarCookie.value === 'true'
    : true

  const showUsageRing = usageRingVisible(navigation, interaction.usageRing)

  const baseNavigation = navigation.flatMap((group) =>
    group.entries.map(({ title, href }) => ({ title, href }))
  )
  const searchNavigation = [
    ...baseNavigation,
    ...(triageCount !== null &&
    !baseNavigation.some((i) => i.href === '/triage')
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
    <ShellChromeProvider
      value={{
        user,
        userRole,
        currentOrg,
        orgs,
        apps,
        uiFeatures,
        notificationCount,
        triageCount,
      }}
    >
      <AppShell defaultOpen={defaultSidebarOpen}>
        {storedTheme?.data ? (
          <PersonalThemeBridge
            key={`${orgId}:${userId}`}
            workspaceId={orgId}
            initial={storedTheme.data}
          />
        ) : null}
        <NavProgress />

        <AppShellSidebarArea>
          <Sidebar
            navigation={navigation}
            user={user}
            currentOrg={currentOrg}
            orgs={orgs}
            uiFeatures={uiFeatures}
            triageCount={triageCount}
            searchNavigation={searchNavigation}
            createActions={createActions}
            quickCreateEnabled={canCreateIssue}
            favorites={
              canReadIssues ? (
                <Suspense fallback={null}>
                  <IssueFavoritesSidebar orgId={orgId} userId={userId} />
                </Suspense>
              ) : undefined
            }
            headerActions={
              <HostedExtensions location="workspace-header-actions" />
            }
          />
        </AppShellSidebarArea>

        <AppShellContent>
          <InteractionPreferencesProvider settings={interaction}>
            <WorkspaceAnnouncementRegion key={`${orgId}:${userId}`} />
            {canTrackTime || showUsageRing ? (
              <div
                className={cn(
                  'flex items-center justify-end gap-2 px-3 py-1',
                  !canTrackTime && 'max-md:h-0 max-md:p-0'
                )}
              >
                {showUsageRing ? (
                  <UsageControl className="max-md:border-line max-md:bg-raised/80 max-md:shadow-pop max-md:fixed max-md:top-(--console-phone-bar-top) max-md:right-[calc(var(--console-page-pad-right)+98px)] max-md:z-45 max-md:size-11 max-md:rounded-full max-md:border max-md:backdrop-blur-xl" />
                ) : null}
                {canTrackTime ? (
                  <GlobalTimer key={JSON.stringify([orgId, userId])} />
                ) : null}
              </div>
            ) : null}
            <ProjectsShortcutsHost triageEnabled={triageCount !== null} />
            <QuickCreateIssueHost
              orgId={orgId}
              userId={userId}
              enabled={canCreateIssue}
            />

            <AppShellBody>
              <AppShellMain>{children}</AppShellMain>
            </AppShellBody>
          </InteractionPreferencesProvider>
        </AppShellContent>

        <div data-has-fab={uiFeatures.globalAdd ? 'true' : undefined}>
          <MobileDock
            navigation={navigation}
            settingsEntries={settingsEntries}
            createActions={createActions}
            quickCreateEnabled={canCreateIssue}
            showSearch={uiFeatures.searchBar}
            notificationCount={notificationCount}
            triageCount={triageCount}
          />
        </div>
        <FloatingGlobalAdd
          actions={createActions}
          enabled={uiFeatures.globalAdd}
        />
      </AppShell>
    </ShellChromeProvider>
  )
}
