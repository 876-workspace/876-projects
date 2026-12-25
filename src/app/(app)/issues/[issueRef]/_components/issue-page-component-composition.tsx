import { Suspense } from 'react'

import { Page } from '@/design-system/layout/page'
import type { ActivityParams } from '@/features/activity/activity-params'
import { IssueDetailData } from './issue-detail-data.js'
import { IssueDetailSkeleton } from './issue-detail-skeleton.js'
import type { IssuePageSection } from './issue-route-page.js'

/**
 * Route composition for the issue view inside the existing Projects shell.
 * The record's layout owns the header and tabs; this draws the active tab and
 * the responsive details rail.
 *
 * - Header, overview content, activity timeline and Details card:
 *   sdk-ui/src/issue-detail.tsx
 * - Tabs, Overview grid, work/relationship/dependency accordions and responsive
 *   Details sheet: issue-tabs.tsx, issue-details-rail.tsx, issue-sheet-root.tsx,
 *   issue-work-panel.tsx and the feature rail panels.
 * - Active tab loading and Delivery composition: issue-detail-data.tsx
 */
export function IssuePageComponentComposition({
  orgId,
  userId,
  canEdit,
  canCreateFromSelection = false,
  canToggleVisibility,
  canViewDelivery,
  canViewDocs = false,
  issueRef,
  section,
  activity,
}: {
  orgId: string
  userId: string
  canEdit: boolean
  canCreateFromSelection?: boolean
  canToggleVisibility: boolean
  canViewDelivery: boolean
  canViewDocs?: boolean
  issueRef: string
  section: IssuePageSection
  activity?: ActivityParams
}) {
  return (
    <Page>
      <Suspense fallback={<IssueDetailSkeleton section={section} />}>
        <IssueDetailData
          orgId={orgId}
          userId={userId}
          canEdit={canEdit}
          canCreateFromSelection={canCreateFromSelection}
          canToggleVisibility={canToggleVisibility}
          canViewDelivery={canViewDelivery}
          canViewDocs={canViewDocs}
          issueRef={issueRef}
          section={section}
          activity={activity}
        />
      </Suspense>
    </Page>
  )
}
