import { Suspense, type ReactNode } from 'react'

import { RecordChrome } from '@/features/records/record-chrome'
import { recordViewer } from '@/lib/records/access'

import { IssueRecordHeader } from './_components/issue-record-header'
import { IssueRecordHeaderSkeleton } from './_components/issue-record-header-skeleton'
import { IssueSheetRoot } from './_components/issue-sheet-root'

export default async function IssueLayout({
  children,
  params,
}: {
  children: ReactNode
  params: Promise<{ issueRef: string }>
}) {
  const [{ issueRef }, viewer] = await Promise.all([
    params,
    recordViewer({ module: 'issues', permission: 'issues.view' }),
  ])
  return (
    // The header's Details button opens the sheet the page draws.
    <IssueSheetRoot>
      <RecordChrome
        key={issueRef}
        kind="issue"
        header={
          viewer ? (
            <Suspense fallback={<IssueRecordHeaderSkeleton />}>
              <IssueRecordHeader
                orgId={viewer.orgId}
                userId={viewer.userId}
                access={viewer.access}
                issueRef={issueRef}
              />
            </Suspense>
          ) : null
        }
      >
        {children}
      </RecordChrome>
    </IssueSheetRoot>
  )
}
