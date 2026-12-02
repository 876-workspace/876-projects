import { requireProjectsContext } from '@/lib/auth/require-projects-context'
import { resolveCrmAccessViewer } from '@/lib/auth/app-access'
import { getWorkspace } from '@/lib/clients/workspace'

import { buildAccessEntries } from '@/components/access/entries'
import type { AppMembership, AppRole } from '@/types/users'
import { loadMemberAppMemberships } from '../../_data.js'
import { MemberAccessPanel } from '../_components/member-access-panel.js'
import { Callout } from '@/design-system/data/callout'

export default async function MemberAccessPage({
  params,
}: {
  params: Promise<{ membershipId: string }>
}) {
  const { membershipId } = await params
  const context = await requireProjectsContext()
  const membershipsPromise = loadMemberAppMemberships(
    context.orgId,
    membershipId
  )
  const rolesPromise = membershipsPromise.then((result) =>
    result.error
      ? Promise.resolve({
          rolesByApp: new Map<string, AppRole[]>(),
          errors: [],
        })
      : loadRoles(context.orgId, result.memberships)
  )
  const [accessResult, membershipsResult, rolesResult] = await Promise.all([
    resolveCrmAccessViewer(context.orgId),
    membershipsPromise,
    rolesPromise,
  ])

  // A resolution outage is not permission. Read-only is the fail-closed answer
  // for both a denial and an unavailable check.
  const canManage =
    accessResult.status === 'ok' && accessResult.viewer.canManageAppAccess
  if (membershipsResult.error)
    return (
      <Callout
        tone="negative"
        role="alert"
        label="App access could not be loaded"
      >
        {membershipsResult.error.message}
      </Callout>
    )

  return (
    <div className="flex flex-col gap-4">
      {rolesResult.errors.map(({ appId, appName, error }) => (
        <Callout
          tone="negative"
          role="alert"
          label={`${appName} roles could not be loaded`}
          key={appId}
        >
          {error.message}
        </Callout>
      ))}
      <MemberAccessPanel
        entries={buildAccessEntries(
          membershipsResult.memberships,
          rolesResult.rolesByApp
        )}
        membershipId={membershipId}
        readOnly={!canManage}
      />
    </div>
  )
}

async function loadRoles(orgId: string, memberships: AppMembership[]) {
  const workspace = await getWorkspace()
  const apps = new Map(
    memberships
      .filter((membership) => membership.entitled)
      .map((membership) => [membership.app_id, membership.app_name])
  )
  const results = await Promise.all(
    [...apps].map(async ([appId, appName]) => ({
      appId,
      appName,
      result: await workspace.orgAppRoles.list(orgId, appId),
    }))
  )

  return {
    rolesByApp: new Map(
      results.map(({ appId, result }) => [appId, result.data?.data ?? []])
    ),
    errors: results.flatMap(({ appId, appName, result }) =>
      result.error ? [{ appId, appName, error: result.error }] : []
    ),
  }
}
