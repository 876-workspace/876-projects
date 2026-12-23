'use client'

import { createContext, use, type ReactNode } from 'react'

import type { AppSwitcherApp } from '@/components/ui/components/app-switcher'
import type { OrgSwitcherOrg } from '@/components/ui/components/org-switcher'
import type { SidebarUserMenuUser } from '@/components/ui/components/sidebar-user-menu'
import type { ProjectsUiFeatures } from '@/types/features'
import type { UsageViewer } from '@/types/usage'

export type ShellChrome = {
  /** Who is signed in to which organization, for data kept on this device. */
  viewer?: UsageViewer
  user: SidebarUserMenuUser
  userRole?: string | null
  currentOrg: OrgSwitcherOrg
  orgs: OrgSwitcherOrg[]
  apps: AppSwitcherApp[]
  uiFeatures: ProjectsUiFeatures
  notificationCount: number
  triageCount: number | null
}

const ShellChromeContext = createContext<ShellChrome | null>(null)

/**
 * Hands signed-in user, org/app switcher data, feature flags, and unread
 * counts to phone chrome components (MobileDock, AccountSheet, SettingsNav).
 */
export function ShellChromeProvider({
  value,
  children,
}: {
  value: ShellChrome
  children: ReactNode
}) {
  return <ShellChromeContext value={value}>{children}</ShellChromeContext>
}

/** Null when rendered outside the shell, such as an isolated test. */
export function useShellChrome(): ShellChrome | null {
  return use(ShellChromeContext)
}
