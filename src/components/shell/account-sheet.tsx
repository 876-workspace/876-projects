'use client'

import { useState, type ReactElement } from 'react'

import type { AppSwitcherApp } from '@/components/ui/components/app-switcher'
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from '@/components/ui/components/avatar'
import type { OrgSwitcherOrg } from '@/components/ui/components/org-switcher'
import type { SidebarUserMenuUser } from '@/components/ui/components/sidebar-user-menu'
import { request } from '@/lib/client/request'

import {
  BottomSheet,
  BottomSheetContent,
  BottomSheetDescription,
  BottomSheetTitle,
  BottomSheetTrigger,
} from './bottom-sheet.js'
import {
  GroupedList,
  GroupedListRow,
  GroupedListSection,
} from '@/design-system/navigation/grouped-list'
import { DestinationTile } from './nav-icons.js'
import { ThemeToggle } from './theme-toggle.js'

/** The 876 Account Center's home in the consumer app. */
const ACCOUNT_CENTER_PATH = '/app'

export function getInitials(name: string, email: string): string {
  const source = name.trim() || email.trim()
  const words = source.split(/\s+/).filter(Boolean)

  if (words.length >= 2) return `${words[0][0]}${words[1][0]}`.toUpperCase()

  return source.slice(0, 2).toUpperCase()
}

/** The Account Center URL, or null when its origin is not configured. */
export function accountCenterUrl(): string | null {
  const origin = process.env.NEXT_PUBLIC_APP_URL
  return origin ? `${origin.replace(/\/$/, '')}${ACCOUNT_CENTER_PATH}` : null
}

/**
 * The phone's account sheet, opened from the More sheet's account row or the
 * Settings index account card (Console D05): full height, an accent-tinted
 * header with a large avatar, name, email, and Edit profile pill; then
 * Appearance (Light / Dark / System), Organization, Notifications, Install
 * app, and optional Switch app; then Sign out centred alone in pink.
 */
export function AccountSheet({
  user,
  userRole,
  currentOrg,
  orgs = [],
  apps = [],
  showThemeSwitcher = true,
  showOrgSwitcher = false,
  showAppSwitcher = false,
  notificationCount = 0,
  trigger,
  onNavigate,
}: {
  user: SidebarUserMenuUser
  userRole?: string | null
  currentOrg?: OrgSwitcherOrg
  orgs?: OrgSwitcherOrg[]
  apps?: AppSwitcherApp[]
  showThemeSwitcher?: boolean
  showOrgSwitcher?: boolean
  showAppSwitcher?: boolean
  notificationCount?: number
  /** The element that opens the sheet, such as the account row. */
  trigger: ReactElement
  /** Called when a row navigates away, so the host can close itself too. */
  onNavigate?: () => void
}) {
  const [open, setOpen] = useState(false)
  const [pending, setPending] = useState(false)
  const [switchingOrgId, setSwitchingOrgId] = useState<string | null>(null)
  const [orgsExpanded, setOrgsExpanded] = useState(false)
  const profileUrl = accountCenterUrl()
  const initials = getInitials(user.name, user.email)

  async function signOut() {
    if (pending) return
    setPending(true)
    try {
      await request<unknown>('/api/auth/logout', { method: 'POST' })
      window.location.assign('/login')
    } finally {
      setPending(false)
    }
  }

  async function selectOrg(orgId: string) {
    if (orgId === currentOrg?.id || switchingOrgId) return
    setSwitchingOrgId(orgId)
    try {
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
    } finally {
      setSwitchingOrgId(null)
    }
  }

  const follow = () => {
    setOpen(false)
    onNavigate?.()
  }

  const canSwitchOrgs = showOrgSwitcher && orgs.length > 1
  const canSwitchApps = showAppSwitcher && apps.length > 0

  return (
    <BottomSheet
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (!next) setOrgsExpanded(false)
      }}
    >
      <BottomSheetTrigger render={trigger} />
      <BottomSheetContent
        full
        closeClassName="bg-on-tone/20 text-on-tone hover:bg-on-tone/30"
        className="pb-[calc(var(--console-safe-bottom)+24px)]"
      >
        <header
          data-slot="account-sheet-header"
          className="ds-account-header text-on-tone flex flex-col items-center gap-1 px-6 pt-12 pb-10 text-center"
        >
          <Avatar className="ring-on-tone/40 mb-2 size-20 ring-2 after:border-0">
            {user.avatar ? <AvatarImage src={user.avatar} alt="" /> : null}
            <AvatarFallback className="bg-on-tone/20 text-on-tone text-[28px] font-semibold">
              {initials}
            </AvatarFallback>
          </Avatar>
          <BottomSheetTitle className="text-on-tone text-[22px] font-bold">
            {user.name || user.email}
          </BottomSheetTitle>
          {userRole ? (
            <p className="text-small text-on-tone/90 font-medium capitalize">
              {userRole}
            </p>
          ) : null}
          <BottomSheetDescription className="text-body text-on-tone/80">
            {user.email}
          </BottomSheetDescription>
          {profileUrl ? (
            <a
              href={profileUrl}
              className="text-small rounded-pill focus-visible:outline-info bg-on-tone/20 text-on-tone mt-3 inline-flex h-11 items-center px-5 font-semibold outline-none focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              Edit profile
            </a>
          ) : null}
        </header>

        <GroupedList className="-mt-4 px-4">
          {showThemeSwitcher ? (
            <GroupedListSection label="Appearance">
              <li className="p-2">
                <ThemeToggle showIcons={false} />
              </li>
            </GroupedListSection>
          ) : null}

          <GroupedListSection>
            {currentOrg ? (
              <GroupedListRow
                icon={<DestinationTile destination="organization" />}
                title="Organization"
                value={currentOrg.name ?? 'Organization'}
                chevron={canSwitchOrgs}
                onClick={
                  canSwitchOrgs
                    ? () => setOrgsExpanded((expanded) => !expanded)
                    : undefined
                }
              />
            ) : null}
            {canSwitchOrgs && orgsExpanded
              ? orgs.map((org) => {
                  const isCurrent = org.id === currentOrg?.id
                  return (
                    <GroupedListRow
                      key={org.id}
                      title={org.name ?? 'Organization'}
                      value={
                        switchingOrgId === org.id
                          ? 'Switching…'
                          : isCurrent
                            ? 'Current'
                            : undefined
                      }
                      current={isCurrent}
                      disabled={Boolean(switchingOrgId)}
                      chevron={false}
                      onClick={() => void selectOrg(org.id)}
                    />
                  )
                })
              : null}
            {showOrgSwitcher ? (
              <GroupedListRow title="Create workspace" href="/workspaces/new" onClick={follow} />
            ) : null}
            <GroupedListRow
              icon={<DestinationTile destination="notifications" />}
              title="Notifications"
              href="/settings/notifications"
              badge={notificationCount > 0 ? notificationCount : undefined}
              badgeLabel={
                notificationCount > 0
                  ? `${notificationCount} unread`
                  : undefined
              }
              onClick={follow}
            />
            <GroupedListRow
              icon={<DestinationTile destination="install" />}
              title="Install app"
              href="/install"
              onClick={follow}
            />
          </GroupedListSection>

          {canSwitchApps ? (
            <GroupedListSection label="Apps">
              {apps.map((app) => (
                <GroupedListRow
                  key={app.url}
                  icon={<DestinationTile destination="apps" />}
                  title={app.name}
                  value={app.current ? 'Current' : undefined}
                  href={app.url}
                  current={app.current}
                  onClick={follow}
                />
              ))}
            </GroupedListSection>
          ) : null}

          <GroupedListSection>
            <GroupedListRow
              title={pending ? 'Signing out…' : 'Sign out'}
              destructive
              disabled={pending}
              onClick={() => void signOut()}
            />
          </GroupedListSection>
        </GroupedList>
      </BottomSheetContent>
    </BottomSheet>
  )
}
