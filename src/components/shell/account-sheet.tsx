'use client'

import { useState } from 'react'

import type { AppSwitcherApp } from '@/components/ui/components/app-switcher'
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from '@/components/ui/components/avatar'
import type { OrgSwitcherOrg } from '@/components/ui/components/org-switcher'
import type { SidebarUserMenuUser } from '@/components/ui/components/sidebar-user-menu'
import { Spinner } from '@/components/ui/components/spinner'
import { clearLastUsageSummaries } from '@/features/usage/last-usage-summary'
import { forgetPageBackground } from '@/components/ui/lib/page-background'
import { request } from '@/lib/client/request'

import { Overlay } from '@/design-system/adaptive/overlay/overlay'
import { clearListRestore } from '@/design-system/adaptive/resource-list/use-list-restore'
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

/** Signing out and switching workspace, shared by the sheet and More. */
function useAccountActions(currentOrgId: string | undefined) {
  const [pending, setPending] = useState(false)
  const [switchingOrgId, setSwitchingOrgId] = useState<string | null>(null)

  async function signOut() {
    if (pending) return
    setPending(true)
    try {
      await request<unknown>('/api/auth/logout', { method: 'POST' })
      clearLastUsageSummaries()
      clearListRestore()
      forgetPageBackground()
      window.location.assign('/login')
    } finally {
      setPending(false)
    }
  }

  async function selectOrg(orgId: string) {
    if (orgId === currentOrgId || switchingOrgId) return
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
      clearListRestore()
      window.location.assign('/')
    } finally {
      setSwitchingOrgId(null)
    }
  }

  return { pending, switchingOrgId, signOut, selectOrg }
}

/** The workspace row, the workspaces to switch to, and Create workspace. */
function WorkspaceRows({
  currentOrg,
  orgs,
  showOrgSwitcher,
  switchingOrgId,
  onSelect,
  onNavigate,
}: {
  currentOrg?: OrgSwitcherOrg
  orgs: OrgSwitcherOrg[]
  showOrgSwitcher: boolean
  switchingOrgId: string | null
  onSelect: (orgId: string) => void
  onNavigate: () => void
}) {
  const [expanded, setExpanded] = useState(false)
  const canSwitch = showOrgSwitcher && orgs.length > 1
  return (
    <>
      {currentOrg ? (
        <GroupedListRow
          icon={<DestinationTile destination="organization" />}
          title="Organization"
          value={currentOrg.name ?? 'Organization'}
          chevron={canSwitch}
          onClick={canSwitch ? () => setExpanded((open) => !open) : undefined}
        />
      ) : null}
      {canSwitch && expanded
        ? orgs.map((org) => {
            const isCurrent = org.id === currentOrg?.id
            return (
              <GroupedListRow
                key={org.id}
                title={org.name ?? 'Organization'}
                value={
                  switchingOrgId === org.id ? (
                    <Spinner aria-label="Switching" />
                  ) : isCurrent ? (
                    'Current'
                  ) : undefined
                }
                current={isCurrent}
                disabled={Boolean(switchingOrgId)}
                chevron={false}
                onClick={() => onSelect(org.id)}
              />
            )
          })
        : null}
      {showOrgSwitcher ? (
        <GroupedListRow
          title="Create workspace"
          href="/workspaces/new"
          onClick={onNavigate}
        />
      ) : null}
    </>
  )
}

function InstallRow({ onNavigate }: { onNavigate: () => void }) {
  return (
    <GroupedListRow
      icon={<DestinationTile destination="install" />}
      title="Install app"
      href="/install"
      onClick={onNavigate}
    />
  )
}

function AppRows({
  apps,
  onNavigate,
}: {
  apps: AppSwitcherApp[]
  onNavigate: () => void
}) {
  return apps.map((app) => (
    <GroupedListRow
      key={app.url}
      icon={<DestinationTile destination="apps" />}
      title={app.name}
      value={app.current ? 'Current' : undefined}
      href={app.url}
      current={app.current}
      onClick={onNavigate}
    />
  ))
}

function SignOutRow({
  pending,
  onSignOut,
}: {
  pending: boolean
  onSignOut: () => void
}) {
  return (
    <GroupedListRow
      title={
        <span className="inline-flex items-center justify-center gap-2">
          Sign out
          {pending ? <Spinner aria-label="Signing out" /> : null}
        </span>
      }
      destructive
      disabled={pending}
      onClick={onSignOut}
    />
  )
}

/**
 * The account rows of the More sheet: the workspace, Install app and the other
 * apps the caller can open. Notifications is already one of More's places.
 */
export function MoreAccountRows({
  currentOrg,
  orgs = [],
  apps = [],
  showOrgSwitcher = false,
  showAppSwitcher = false,
  onNavigate,
}: {
  currentOrg?: OrgSwitcherOrg
  orgs?: OrgSwitcherOrg[]
  apps?: AppSwitcherApp[]
  showOrgSwitcher?: boolean
  showAppSwitcher?: boolean
  onNavigate: () => void
}) {
  const { switchingOrgId, selectOrg } = useAccountActions(currentOrg?.id)
  return (
    <>
      <WorkspaceRows
        currentOrg={currentOrg}
        orgs={orgs}
        showOrgSwitcher={showOrgSwitcher}
        switchingOrgId={switchingOrgId}
        onSelect={(orgId) => void selectOrg(orgId)}
        onNavigate={onNavigate}
      />
      <InstallRow onNavigate={onNavigate} />
      {showAppSwitcher ? <AppRows apps={apps} onNavigate={onNavigate} /> : null}
    </>
  )
}

export function MoreSignOutRow() {
  const { pending, signOut } = useAccountActions(undefined)
  return <SignOutRow pending={pending} onSignOut={() => void signOut()} />
}

/**
 * The phone's account sheet, opened from the Settings index account card
 * (Console D05): full height, an accent-tinted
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
  open,
  onOpenChange,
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
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Called when a row navigates away, so the host can close itself too. */
  onNavigate?: () => void
}) {
  const { pending, switchingOrgId, signOut, selectOrg } = useAccountActions(
    currentOrg?.id
  )
  const profileUrl = accountCenterUrl()
  const initials = getInitials(user.name, user.email)

  const follow = () => {
    onOpenChange(false)
    onNavigate?.()
  }

  const canSwitchApps = showAppSwitcher && apps.length > 0

  return (
    <Overlay
      id="shell.account"
      intent="inspector"
      // The account sheet belongs to the phone shell and is a sheet at every
      // width it can be opened at; never a docked panel.
      presentationOverride={{ medium: 'sheet', expanded: 'sheet' }}
      detents={[1]}
      open={open}
      onOpenChange={onOpenChange}
      title={user.name || user.email}
    >
      <header
        data-slot="account-sheet-header"
        className="ds-account-header text-on-tone rounded-card flex flex-col items-center gap-1 px-6 pt-8 pb-10 text-center"
      >
        <Avatar className="ring-on-tone/40 mb-2 size-20 ring-2 after:border-0">
          {user.avatar ? <AvatarImage src={user.avatar} alt="" /> : null}
          <AvatarFallback className="bg-on-tone/20 text-on-tone text-[28px] font-semibold">
            {initials}
          </AvatarFallback>
        </Avatar>
        {userRole ? (
          <p className="text-small text-on-tone/90 font-medium capitalize">
            {userRole}
          </p>
        ) : null}
        <p className="text-body text-on-tone/80">{user.email}</p>
        {profileUrl ? (
          <a
            href={profileUrl}
            className="text-small rounded-pill focus-visible:outline-info bg-on-tone/20 text-on-tone mt-3 inline-flex h-11 items-center px-5 font-semibold outline-none focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            Edit profile
          </a>
        ) : null}
      </header>

      <GroupedList className="-mt-4">
        {showThemeSwitcher ? (
          <GroupedListSection label="Appearance">
            <li className="p-2">
              <ThemeToggle showIcons={false} />
            </li>
          </GroupedListSection>
        ) : null}

        <GroupedListSection>
          <WorkspaceRows
            currentOrg={currentOrg}
            orgs={orgs}
            showOrgSwitcher={showOrgSwitcher}
            switchingOrgId={switchingOrgId}
            onSelect={(orgId) => void selectOrg(orgId)}
            onNavigate={follow}
          />
          <GroupedListRow
            icon={<DestinationTile destination="notifications" />}
            title="Notifications"
            href="/settings/notifications"
            badge={notificationCount > 0 ? notificationCount : undefined}
            badgeLabel={
              notificationCount > 0 ? `${notificationCount} unread` : undefined
            }
            onClick={follow}
          />
          <InstallRow onNavigate={follow} />
        </GroupedListSection>

        {canSwitchApps ? (
          <GroupedListSection label="Apps">
            <AppRows apps={apps} onNavigate={follow} />
          </GroupedListSection>
        ) : null}

        <GroupedListSection>
          <SignOutRow pending={pending} onSignOut={() => void signOut()} />
        </GroupedListSection>
      </GroupedList>
    </Overlay>
  )
}
