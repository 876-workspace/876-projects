import { Suspense, type ReactNode } from 'react'
import { redirect } from 'next/navigation'

import { resolveCrmAccessViewer } from '@/lib/auth/app-access'
import {
  requireAppPermission,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { Callout } from '@/design-system/data/callout'
import { Skeleton } from '@/design-system/data/skeleton'

import { UsersRailData } from './_components/users-rail-data.js'
import { UsersShell } from './_components/users-shell.js'

export default async function UsersLayout({
  children,
}: {
  children: ReactNode
}) {
  await requireAppPermission('members.view')
  const context = await requireProjectsContext()
  const result = await resolveCrmAccessViewer(context.orgId)

  // An outage is not a denial. Saying "not found" for either would tell the
  // operator something untrue and give them nothing to act on.
  if (result.status === 'unavailable')
    return (
      <Callout
        tone="negative"
        role="alert"
        label="Access could not be verified"
      >{`Member access is temporarily unavailable (${result.code}). Try again shortly.`}</Callout>
    )

  if (!result.viewer.canReadMembers) redirect('/no-access')

  return (
    <UsersShell
      rail={
        <Suspense fallback={<Skeleton className="h-64" />}>
          <UsersRailData orgId={context.orgId} />
        </Suspense>
      }
    >
      {children}
    </UsersShell>
  )
}
