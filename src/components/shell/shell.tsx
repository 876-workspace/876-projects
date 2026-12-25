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

import { ActionCommandsProvider } from '@/design-system/adaptive/actions/action-commands'
import { PhoneActionsRegistry } from '@/design-system/adaptive/actions/phone-actions'
import {
  CompactOnly,
  RegularOnly,
} from '@/design-system/adaptive/environment/size-class-gate'
import { DockHost } from '@/design-system/adaptive/shell/dock-host'
import { PageChromeProvider } from '@/design-system/adaptive/shell/page-chrome'

import { relatedRowsHref } from '@/lib/views/related-rows-href'

import { PhoneShell } from './phone-shell.js'
import { OfflineBanner } from '@/design-system/adaptive/pwa/offline-banner'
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
          href: relatedRowsHref('/triage', 'team', team.id),
        }))
      : []),
  ]

  const viewer = { orgId, userId }
  const viewerKey = JSON.stringify([orgId, userId])

  return (
    <ShellChromeProvider
      value={{
        viewer,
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
      {/* Page actions and the phone top bar (Console D05, D08): command
          handlers, and what the current page declares for the bar. */}
      <ActionCommandsProvider>
        <PhoneActionsRegistry>
          <PageChromeProvider>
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
                    // Keyed: the sidebar places these beside siblings of its
                    // own, and React asks for keys on server-made elements.
                    canReadIssues ? (
                      <Suspense key="favorites" fallback={null}>
                        <IssueFavoritesSidebar orgId={orgId} userId={userId} />
                      </Suspense>
                    ) : undefined
                  }
                  headerActions={
                    <HostedExtensions
                      key="header-actions"
                      location="workspace-header-actions"
                    />
                  }
                />
              </AppShellSidebarArea>

              <AppShellContent>
                <InteractionPreferencesProvider settings={interaction}>
                  <WorkspaceAnnouncementRegion key={`${orgId}:${userId}`} />
                  <ProjectsShortcutsHost triageEnabled={triageCount !== null} />
                  <QuickCreateIssueHost
                    orgId={orgId}
                    userId={userId}
                    enabled={canCreateIssue}
                  />

                  <AppShellBody>
                    {/* The right-hand region on desktop: the newest docked
                        inspector. */}
                    <DockHost>
                      <AppShellMain>
                        {/* The phone shell: the top bar and its in-flow
                            reserve, the dock and More. */}
                        <PhoneShell
                          navigation={navigation}
                          settingsEntries={settingsEntries}
                          createActions={createActions}
                          globalAdd={uiFeatures.globalAdd}
                          quickCreateEnabled={canCreateIssue}
                          showSearch={uiFeatures.searchBar}
                          status={
                            showUsageRing ? (
                              <CompactOnly>
                                <UsageControl key={viewerKey} viewer={viewer} />
                              </CompactOnly>
                            ) : null
                          }
                        />
                        {/* After the phone shell, so on a phone it starts
                            below the top bar's reserve. */}
                        {canTrackTime || showUsageRing ? (
                          <div
                            className={cn(
                              'ds-float-strip',
                              !canTrackTime && 'compact:hidden'
                            )}
                            data-timer={canTrackTime ? '' : undefined}
                          >
                            <div className="ds-float-strip-inner">
                              {showUsageRing ? (
                                <RegularOnly>
                                  <UsageControl
                                    key={viewerKey}
                                    viewer={viewer}
                                  />
                                </RegularOnly>
                              ) : null}
                              {canTrackTime ? (
                                <GlobalTimer key={viewerKey} />
                              ) : null}
                            </div>
                          </div>
                        ) : null}
                        <OfflineBanner />
                        {children}
                      </AppShellMain>
                    </DockHost>
                  </AppShellBody>
                </InteractionPreferencesProvider>
              </AppShellContent>
            </AppShell>
          </PageChromeProvider>
        </PhoneActionsRegistry>
      </ActionCommandsProvider>
    </ShellChromeProvider>
  )
}
