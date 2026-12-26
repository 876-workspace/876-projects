import { Suspense, type ReactNode } from 'react'

import { Skeleton } from '@/design-system/data/skeleton'
import { InitiativeRecordHeader } from '@/features/initiatives/initiative-record-header'
import { RecordChrome } from '@/features/records/record-chrome'
import { canAccess } from '@/lib/auth/access-context'
import { recordViewer } from '@/lib/records/access'

export default async function InitiativeLayout({
  children,
  params,
}: {
  children: ReactNode
  params: Promise<{ initiativeId: string }>
}) {
  const [{ initiativeId }, viewer] = await Promise.all([
    params,
    recordViewer({ module: 'projects', permission: 'projects.view' }),
  ])
  return (
    <RecordChrome
      key={initiativeId}
      kind="initiative"
      header={
        viewer ? (
          <Suspense fallback={<Skeleton className="h-20" />}>
            <InitiativeRecordHeader
              orgId={viewer.orgId}
              initiativeId={decodeURIComponent(initiativeId)}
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
