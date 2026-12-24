import { PostDraftScope } from '@/features/collaboration/components/post-draft-scope'
import { Suspense, type ReactNode } from 'react'
import { InterfaceFontSizeMarker } from '@/components/shell/interface-font-size-marker'
import type { WorkspaceIdentity } from '@876/projects/contracts'
import { redirect } from 'next/navigation'

import { resolveNavigation } from '@876/projects/shared/core/access/index'
import { buildAppsDirectory } from '@876/projects/shared/core/lib/apps-directory'

import { hostedSlots } from '@/app-host/hosted-slots'
import { mergeShellNavigation } from '@/components/shell/hosted-navigation'
import { Shell } from '@/components/shell/shell'
import { resolveSettingsNav } from './settings/_lib/resolve-settings-nav.js'
import {
  callerRoleKeys,
  orgScopeModules,
  resolveCustomModuleNavEntries,
  visibleModules,
} from '@/lib/custom-modules/module-access'
import {
  canAccess,
  canAccessModule,
  resolveAccessContext,
} from '@/lib/auth/access-context'
import { resolveCreateActions } from '@/lib/auth/create-actions'
import { getProjectsContextResult } from '@/lib/auth/context'
import { PROJECTS_NAVIGATION as navConfig } from '@876/projects/product'
import { getFeatures } from '@/lib/features'
import { getAuthSession, isSignedSession } from '@/lib/auth/session'
import { isLocalIdentity } from '@/lib/configuration'
import { FrameTiming } from '@/lib/performance/frame-timing'
import { REAUTH_PARAM, shouldReauthenticate } from '@/lib/auth/reauth'
import { Callout } from '@/design-system/data/callout'
import { EnvironmentProvider } from '@/design-system/adaptive/environment/environment-provider'
import { resolveInitialEnvironment } from '@/design-system/adaptive/environment/resolve-initial-environment'

export default async function AppLayout({ children }: { children: ReactNode }) {
  const result = await getProjectsContextResult()

  if (result.status === 'signed-out') redirect('/login')
  if (result.status === 'unavailable') redirect('/unavailable')
  if (result.status === 'no-organization') redirect('/onboarding')

  const { accessStatus, orgName, role, organizations, orgId, orgSlug, userId } =
    result.context
  if (accessStatus === 'blocked') redirect('/no-access')
  if (accessStatus !== 'active' && accessStatus !== 'trialing') {
    if (role === 'super-admin' || role === 'admin') redirect('/onboarding')
    redirect('/no-access')
  }

  const access = await resolveAccessContext(userId, orgId)
  const session = await getAuthSession()
  // Core or the Projects API rejected the session's bearer token (ended,
  // expired, malformed, foreign or missing its organization). That is a
  // sign-out, not an outage: send the user to sign in again.
  if (
    access.status === 'unavailable' &&
    shouldReauthenticate(
      access.code,
      isSignedSession(session) ? session.accessToken : null
    )
  )
    redirect(`/login?${REAUTH_PARAM}=1`)
  if (access.status === 'ok' && access.context.permissions.length === 0)
    redirect('/no-access')

  const user = isSignedSession(session) ? session.user : null
  const email = user?.email ?? ''
  const displayName =
    [user?.firstName, user?.lastName].filter(Boolean).join(' ') ||
    email ||
    'User'

  const orgs = organizations.map((org) => ({
    id: org.id,
    name: org.name,
    slug: org.slug ?? org.id,
    role: org.role,
  }))
  const currentOrg = orgs.find((org) => org.id === orgId) ??
    orgs[0] ?? { id: orgId, name: orgName, slug: orgSlug ?? orgId }

  const [{ uiFeatures }, environment] = await Promise.all([
    getFeatures(),
    resolveInitialEnvironment(),
  ])

  let customModuleNav: ReturnType<typeof resolveCustomModuleNavEntries>[] = []
  if (access.status === 'ok') {
    try {
      const roleKeys = callerRoleKeys(access.context.permissions)
      const { serviceWithRoleKeys: withRoles } =
        await import('@/lib/custom-modules/service-with-roles')
      const listed = await withRoles(roleKeys).customModules.listModules(orgId)
      if (listed.data) {
        const visible = visibleModules(
          orgScopeModules(listed.data.data),
          roleKeys
        )
        if (visible.length > 0)
          customModuleNav = [resolveCustomModuleNavEntries(visible)]
      }
    } catch {
      customModuleNav = []
    }
  }

  let notificationCount = 0
  let identity: WorkspaceIdentity | null = null
  try {
    const { projects } = await import('@/lib/clients/projects')
    const [notifications, workspace] = await Promise.allSettled([
      projects.notifications.list(orgId, userId),
      projects.tenants.readWorkspaceIdentity(orgId),
    ])
    if (notifications.status === 'fulfilled' && notifications.value.data)
      notificationCount = notifications.value.data.data.filter(
        (notification) => notification.readAt === null
      ).length
    if (workspace.status === 'fulfilled')
      identity = workspace.value.data?.identity ?? null
  } catch {
    notificationCount = 0
  }

  let triageCount: number | null = null
  let triageTeams: Array<{ id: string; name: string }> = []
  try {
    const { getTriageTeams } = await import('@/lib/triage/summary')
    const { teams } = await getTriageTeams(orgId, userId)
    triageTeams = teams.map(({ id, name }) => ({ id, name }))
    if (teams.length > 0)
      triageCount = teams.reduce((total, team) => total + team.count, 0)
  } catch {
    triageCount = null
  }

  const settingsEntries =
    access.status === 'ok'
      ? resolveSettingsNav(access.context).flatMap((group) =>
          group.items.flatMap((item) =>
            item.availability === 'available' && item.href
              ? [
                  {
                    label: item.label,
                    href: item.href,
                    icon: item.icon,
                    keywords: item.keywords,
                  },
                ]
              : []
          )
        )
      : []

  return (
    <EnvironmentProvider initial={environment}>
      <Shell
        user={{ name: displayName, email, avatar: user?.avatar ?? null }}
        userRole={role}
        currentOrg={
          identity
            ? {
                ...currentOrg,
                name: identity.name,
                workspaceIcon: identity.icon,
              }
            : currentOrg
        }
        orgs={orgs}
        apps={
          isLocalIdentity() ? [] : buildAppsDirectory({ current: 'projects' })
        }
        uiFeatures={{
          ...uiFeatures,
          orgSwitcher: !isLocalIdentity() && uiFeatures.orgSwitcher,
        }}
        navigation={
          access.status === 'ok'
            ? [
                ...resolveNavigation(
                  mergeShellNavigation(
                    navConfig,
                    hostedSlots.navigation,
                    hostedSlots.pages
                  ),
                  access.context
                ),
                ...customModuleNav,
              ]
            : []
        }
        settingsEntries={settingsEntries}
        notificationCount={notificationCount}
        triageCount={triageCount}
        triageTeams={triageTeams}
        canTrackTime={
          access.status === 'ok' &&
          canAccessModule(access.context, 'time-tracking') &&
          canAccess(access.context, 'projects.view') &&
          canAccess(access.context, 'projects.edit')
        }
        orgId={orgId}
        userId={userId}
        canReadIssues={
          access.status === 'ok' && canAccess(access.context, 'issues.view')
        }
        canCreateIssue={
          access.status === 'ok' && canAccess(access.context, 'issues.create')
        }
        createActions={
          access.status === 'ok' ? resolveCreateActions(access.context) : []
        }
      >
        <PostDraftScope orgId={orgId} userId={userId} />
        <FrameTiming />
        {access.status === 'ok' &&
        canAccess(access.context, 'projects.view') ? (
          <Suspense fallback={null}>
            <InterfaceFontSizeMarker orgId={orgId} userId={userId} />
          </Suspense>
        ) : null}
        {access.status === 'unavailable' ? (
          <Callout
            tone="negative"
            role="alert"
            label="Access could not be verified"
          >
            {'App access is temporarily unavailable. Try again shortly.'}
          </Callout>
        ) : (
          children
        )}
      </Shell>
    </EnvironmentProvider>
  )
}
