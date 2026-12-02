import { PostDraftScope } from '@/features/collaboration/components/post-draft-scope'
import type { ReactNode } from 'react'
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
import { canAccess, resolveAccessContext } from '@/lib/auth/access-context'
import { resolveCreateActions } from '@/lib/auth/create-actions'
import { getProjectsContextResult } from '@/lib/auth/context'
import { PROJECTS_NAVIGATION as navConfig } from '@876/projects/product'
import { getFeatures } from '@/lib/features'
import { getAuthSession, isSignedSession } from '@/lib/auth/session'
import { isLocalIdentity } from '@/lib/configuration'
import { REAUTH_PARAM, shouldReauthenticate } from '@/lib/auth/reauth'
import { Callout } from '@/design-system/data/callout'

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

  const { uiFeatures } = await getFeatures()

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
  try {
    const { projects } = await import('@/lib/clients/projects')
    const notifications = await projects.notifications.list(orgId, userId)
    if (notifications.data)
      notificationCount = notifications.data.data.filter(
        (notification) => notification.readAt === null
      ).length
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

  let savedViews: Array<{ id: string; name: string; href: string; icon: string }> =
    []
  try {
    const { projects } = await import('@/lib/clients/projects')
    const views = await projects.savedViews.list(orgId, {
      scopeType: 'tenant',
    })
    if (views.data) {
      savedViews = views.data.data.map((view) => {
        const href =
          view.subjectType === 'project'
            ? `/projects?view=${encodeURIComponent(view.id)}`
            : view.subjectType === 'initiative'
              ? `/initiatives?view=${encodeURIComponent(view.id)}`
              : `/issues?view=${encodeURIComponent(view.id)}`
        const icon =
          view.subjectType === 'project'
            ? 'projects'
            : view.subjectType === 'initiative'
              ? 'initiatives'
              : 'issues'
        return { id: view.id, name: view.name, href, icon }
      })
    }
  } catch {
    savedViews = []
  }

  return (
    <Shell
      user={{ name: displayName, email, avatar: user?.avatar ?? null }}
      userRole={role}
      currentOrg={currentOrg}
      orgs={orgs}
      apps={
        isLocalIdentity() ? [] : buildAppsDirectory({ current: 'projects' })
      }
      uiFeatures={uiFeatures}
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
      savedViews={savedViews}
      settingsEntries={settingsEntries}
      notificationCount={notificationCount}
      triageCount={triageCount}
      triageTeams={triageTeams}
      orgId={orgId}
      userId={userId}
      canCreateIssue={
        access.status === 'ok' && canAccess(access.context, 'issues.create')
      }
      createActions={
        access.status === 'ok' ? resolveCreateActions(access.context) : []
      }
    >
      <PostDraftScope orgId={orgId} userId={userId} />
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
  )
}
