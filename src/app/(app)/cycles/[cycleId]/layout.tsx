import { Suspense, type ReactNode } from 'react'

import { Skeleton } from '@/design-system/data/skeleton'
import { RecordChrome } from '@/features/records/record-chrome'
import { canAccess } from '@/lib/auth/access-context'
import { recordViewer } from '@/lib/records/access'

import { CycleRecordHeader } from './_components/cycle-record-header'

export default async function CycleLayout({
  children,
  params,
}: {
  children: ReactNode
  params: Promise<{ cycleId: string }>
}) {
  const [{ cycleId }, viewer] = await Promise.all([
    params,
    recordViewer({ module: 'cycles', permission: 'projects.view' }),
  ])
  return (
    <RecordChrome
      key={cycleId}
      kind="cycle"
      header={
        viewer ? (
          <Suspense fallback={<Skeleton className="h-20" />}>
            <CycleRecordHeader
              orgId={viewer.orgId}
              cycleId={decodeURIComponent(cycleId)}
              canEdit={canAccess(viewer.access, 'projects.edit')}
            />
          </Suspense>
        ) : null
      }
    >
      {children}
    </RecordChrome>
  )
}
