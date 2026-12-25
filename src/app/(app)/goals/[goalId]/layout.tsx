import { Suspense, type ReactNode } from 'react'

import { Skeleton } from '@/design-system/data/skeleton'
import { RecordChrome } from '@/features/records/record-chrome'
import { recordViewer } from '@/lib/records/access'

import { GoalRecordHeader } from './_components/goal-record-header'

export default async function GoalLayout({
  children,
  params,
}: {
  children: ReactNode
  params: Promise<{ goalId: string }>
}) {
  const [{ goalId }, viewer] = await Promise.all([
    params,
    recordViewer({ module: 'goals', permission: 'projects.view' }),
  ])
  return (
    <RecordChrome
      key={goalId}
      kind="goal"
      header={
        viewer ? (
          <Suspense fallback={<Skeleton className="h-20" />}>
            <GoalRecordHeader
              orgId={viewer.orgId}
              userId={viewer.userId}
              access={viewer.access}
              goalId={goalId}
            />
          </Suspense>
        ) : null
      }
    >
      {children}
    </RecordChrome>
  )
}
