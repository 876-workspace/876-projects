import { PostDraftScope } from '@/features/collaboration/components/post-draft-scope'
import { Suspense, type ReactNode } from 'react'
import { InterfaceFontSizeMarker } from '@/components/shell/interface-font-size-marker'
import { redirect } from 'next/navigation'

import { resolveNavigation } from '@876/projects/shared/core/access/index'
import { buildAppsDirectory } from '@876/projects/shared/core/lib/apps-directory'

import { hostedSlots } from '@/app-host/hosted-slots'
import { mergeShellNavigation } from '@/components/shell/hosted-navigation'
import { Shell } from '@/components/shell/shell'
import { resolveSettingsNav } from '../settings/_lib/resolve-settings-nav.js'
import { callerRoleKeys } from '@/lib/custom-modules/module-access'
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
import {
  REAUTH_PARAM,
  shouldReauthenticate,
  signInPath,
} from '@/lib/auth/reauth'
import { readShellFrame } from '@/lib/shell/shell-frame'
import { Callout } from '@/design-system/data/callout'
import { EnvironmentProvider } from '@/design-system/adaptive/environment/environment-provider'
import { resolveInitialEnvironment } from '@/design-system/adaptive/environment/resolve-initial-environment'

/**
 * The signed-in frame: confirms access, then renders the frame and the page.
 * Nothing of the page is shown until every check here has passed.
 */
export async function SignedInFrame({ children }: { children: ReactNode }) {
  const result = await getProjectsContextResult()

  if (result.status === 'signed-out') redirect(signInPath(result.rejected))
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

  // Started once access is settled and never awaited: the frame does not wait
  // for its optional parts.
  const frame = readShellFrame({
    organizationId: orgId,
    userId,
    roleKeys:
      access.status === 'ok'
        ? callerRoleKeys(access.context.permissions)
        : null,
  })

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
        currentOrg={currentOrg}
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
            ? resolveNavigation(
                mergeShellNavigation(
                  navConfig,
                  hostedSlots.navigation,
                  hostedSlots.pages
                ),
                access.context
              )
            : []
        }
        settingsEntries={settingsEntries}
        frame={frame}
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
