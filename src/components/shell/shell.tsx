import { Suspense, type ReactNode } from 'react'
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
import { savedSidebarOpen } from '@/design-system/layout/sidebar-cookie'
import { IssueFavoritesSidebar } from '@/features/projects/components/issue-favorites-data'
import { QuickCreateIssueHost } from '@/features/projects/components/quick-create-issue'
import type { CreateAction } from '@/lib/auth/create-actions'
import { HostedExtensions } from '@/app-host/extensions'

import { ActionCommandsProvider } from '@/design-system/adaptive/actions/action-commands'
import { PhoneActionsRegistry } from '@/design-system/adaptive/actions/phone-actions'
import { DockHost } from '@/design-system/adaptive/shell/dock-host'
import { PageChromeProvider } from '@/design-system/adaptive/shell/page-chrome'

import { OfflineBanner } from '@/design-system/adaptive/pwa/offline-banner'
import {
  FrameFloatStrip,
  FrameInteractionPreferences,
  FramePhoneShell,
  FrameShellChrome,
  FrameShortcutsHost,
  FrameSidebar,
  FrameThemeBridge,
  ShellFrameProvider,
} from './shell-frame.js'
import type { ShellFrameData } from '@/types/shell-frame'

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
  frame,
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
  /** The optional parts of the frame, on their way; nothing waits for them. */
  frame: Promise<ShellFrameData>
  createActions: CreateAction[]
  orgId: string
  userId: string
  canCreateIssue: boolean
  canTrackTime?: boolean
  canReadIssues?: boolean
}) {
  const defaultSidebarOpen = savedSidebarOpen(await cookies())

  const viewer = { orgId, userId }
  const viewerKey = JSON.stringify([orgId, userId])

  return (
    <ShellFrameProvider frame={frame} viewerKey={viewerKey}>
      <FrameShellChrome
        value={{
          viewer,
          user,
          userRole,
          currentOrg,
          orgs,
          apps,
          uiFeatures,
        }}
      >
        {/* Page actions and the phone top bar (Console D05, D08): command
          handlers, and what the current page declares for the bar. */}
        <ActionCommandsProvider>
          <PhoneActionsRegistry>
            <PageChromeProvider>
              <AppShell defaultOpen={defaultSidebarOpen}>
                <FrameThemeBridge viewer={viewer} />
                <NavProgress />

                <AppShellSidebarArea>
                  <FrameSidebar
                    navigation={navigation}
                    user={user}
                    currentOrg={currentOrg}
                    orgs={orgs}
                    uiFeatures={uiFeatures}
                    createActions={createActions}
                    quickCreateEnabled={canCreateIssue}
                    favorites={
                      canReadIssues ? (
                        <Suspense key="favorites" fallback={null}>
                          <IssueFavoritesSidebar
                            orgId={orgId}
                            userId={userId}
                          />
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
                  <FrameInteractionPreferences>
                    <WorkspaceAnnouncementRegion key={`${orgId}:${userId}`} />
                    <FrameShortcutsHost />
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
                            reserve, the dock and More. On phones the usage
                            ring and the timer sit in the bar's actions
                            capsule. */}
                          <FramePhoneShell
                            navigation={navigation}
                            viewer={viewer}
                            canTrackTime={canTrackTime}
                            settingsEntries={settingsEntries}
                            createActions={createActions}
                            globalAdd={uiFeatures.globalAdd}
                            quickCreateEnabled={canCreateIssue}
                            showSearch={uiFeatures.searchBar}
                          />
                          {/* Medium and expanded only. */}
                          <FrameFloatStrip
                            navigation={navigation}
                            viewer={viewer}
                            canTrackTime={canTrackTime}
                          />
                          <OfflineBanner />
                          {children}
                        </AppShellMain>
                      </DockHost>
                    </AppShellBody>
                  </FrameInteractionPreferences>
                </AppShellContent>
              </AppShell>
            </PageChromeProvider>
          </PhoneActionsRegistry>
        </ActionCommandsProvider>
      </FrameShellChrome>
    </ShellFrameProvider>
  )
}
