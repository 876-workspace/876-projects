import { Suspense, type ReactNode } from 'react'
import { redirect } from 'next/navigation'

import { resolveCrmAccessViewer } from '@/lib/auth/app-access'
import {
  requireAppPermission,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'

import { UsersListData } from './_components/users-list-data.js'
import { UsersListSkeleton } from './_components/users-list-skeleton.js'
import { UsersShell } from './_components/users-shell.js'
import { USER_STATUS_OPTIONS } from './_lib/user-status.js'
import { resolveListView } from '@/lib/personalization/list-view'
import { Callout } from '@/design-system/data/callout'

export default async function UsersLayout({
  children,
}: {
  children: ReactNode
}) {
  await requireAppPermission('members.view')
  const context = await requireProjectsContext()
  const [result, statusView] = await Promise.all([
    resolveCrmAccessViewer(context.orgId),
    resolveListView('users.status', undefined, USER_STATUS_OPTIONS, 'active'),
  ])

  // An outage is not a denial. Saying "not found" for either would tell the
  // operator something untrue and give them nothing to act on.
  if (result.status === 'unavailable')
    return (
      <UsersShell
        list={null}
        preferredStatus={statusView.value}
        statusPreference={statusView.preference}
      >
        <Callout
          tone="negative"
          role="alert"
          label="Access could not be verified"
        >{`Member access is temporarily unavailable (${result.code}). Try again shortly.`}</Callout>
      </UsersShell>
    )

  if (!result.viewer.canReadMembers) redirect('/no-access')

  return (
    <UsersShell
      preferredStatus={statusView.value}
      statusPreference={statusView.preference}
      list={
        <Suspense fallback={<UsersListSkeleton />}>
          <UsersListData
            orgId={context.orgId}
            userId={context.userId}
            canInviteMembers={Boolean(result.viewer.canInviteMembers)}
            canManageMembers={Boolean(result.viewer.canManageMembers)}
            viewerMembershipId={result.viewer.membershipId}
          />
        </Suspense>
      }
    >
      {children}
    </UsersShell>
  )
}
