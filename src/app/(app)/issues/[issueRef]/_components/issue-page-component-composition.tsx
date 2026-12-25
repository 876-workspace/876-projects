import { Suspense } from 'react'

import { Page } from '@/design-system/layout/page'
import type { ActivityParams } from '@/features/activity/activity-params'
import type { IssueCollection } from '@/features/projects/issues/issue-collection'
import { IssueDetailData } from './issue-detail-data.js'
import { IssueDetailSkeleton } from './issue-detail-skeleton.js'
import type { IssuePageSection } from './issue-route-page.js'
import { IssueSheetRoot } from './issue-sheet-root.js'

/**
 * Route composition for the issue view inside the existing Projects shell.
 * The issue view owns its scrolling header, route navigation, active page and responsive
 * details rail; global navigation remains in the app shell.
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
  canTrackTime = false,
  canCreateFromSelection = false,
  canToggleVisibility,
  canViewDelivery,
  canViewDocs = false,
  issueRef,
  section,
  activity,
  collection,
}: {
  orgId: string
  userId: string
  canEdit: boolean
  canTrackTime?: boolean
  canCreateFromSelection?: boolean
  canToggleVisibility: boolean
  canViewDelivery: boolean
  canViewDocs?: boolean
  issueRef: string
  section: IssuePageSection
  activity?: ActivityParams
  collection: IssueCollection | null
}) {
  return (
    <IssueSheetRoot>
      <Page>
        <Suspense fallback={<IssueDetailSkeleton section={section} />}>
          <IssueDetailData
            orgId={orgId}
            userId={userId}
            canEdit={canEdit}
            canTrackTime={canTrackTime}
            canCreateFromSelection={canCreateFromSelection}
            canToggleVisibility={canToggleVisibility}
            canViewDelivery={canViewDelivery}
            canViewDocs={canViewDocs}
            issueRef={issueRef}
            section={section}
            activity={activity}
            collection={collection}
          />
        </Suspense>
      </Page>
    </IssueSheetRoot>
  )
}
