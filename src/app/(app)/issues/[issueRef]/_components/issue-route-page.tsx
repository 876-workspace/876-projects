import { parseActivityParams } from '@/features/activity/activity-params'
import { readIssueCollection } from '@/features/projects/issues/issue-collection'
import { canAccess, canAccessModule } from '@/lib/auth/access-context'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'

import { IssuePageComponentComposition } from './issue-page-component-composition.js'

export type IssuePageSection =
  'overview' | 'delivery' | 'discussion' | 'activity' | 'files'

export async function IssueRoutePage({
  params,
  section,
  searchParams,
}: {
  params: Promise<{ issueRef: string }>
  section: IssuePageSection
  searchParams?: Promise<Record<string, string | string[] | undefined>>
}) {
  const access = await requireAppAccess({
    module: 'issues',
    permission: 'issues.view',
  })
  const { orgId, userId } = await requireProjectsContext()
  const { issueRef } = await params

  const query = await searchParams

  return (
    <IssuePageComponentComposition
      orgId={orgId}
      userId={userId}
      canEdit={canAccess(access, 'issues.edit')}
      canTrackTime={
        canAccessModule(access, 'time-tracking') &&
        canAccess(access, 'projects.view') &&
        canAccess(access, 'projects.edit')
      }
      canCreateFromSelection={
        canAccess(access, 'issues.create') && canAccess(access, 'issues.edit')
      }
      canToggleVisibility={canAccess(access, 'projects.edit')}
      canViewDelivery={canAccess(access, 'delivery.view')}
      canViewDocs={
        canAccessModule(access, 'projects') &&
        canAccess(access, 'projects.view')
      }
      issueRef={issueRef}
      section={section}
      activity={parseActivityParams(query ?? {})}
      collection={readIssueCollection(query ?? {})}
    />
  )
}
