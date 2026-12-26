import { Suspense, type ReactNode } from 'react'

import { Skeleton } from '@/design-system/data/skeleton'
import { PlanRecordHeader } from '@/features/collaboration/components/plan-record-header'
import { PlanTabs } from '@/features/collaboration/components/plan-tabs'
import { RecordChrome } from '@/features/records/record-chrome'
import { canAccess } from '@/lib/auth/access-context'
import { recordViewer } from '@/lib/records/access'

export default async function PlanLayout({
  children,
  params,
}: {
  children: ReactNode
  params: Promise<{ projectId: string; planId: string }>
}) {
  const [{ projectId, planId }, viewer] = await Promise.all([
    params,
    recordViewer({ module: 'delivery', permission: 'projects.view' }),
  ])
  return (
    <RecordChrome
      key={planId}
      kind="plan"
      header={
        viewer ? (
          <>
            <Suspense fallback={<Skeleton className="h-20" />}>
              <PlanRecordHeader
                orgId={viewer.orgId}
                projectId={projectId}
                planId={planId}
              />
            </Suspense>
            <PlanTabs
              projectId={projectId}
              planId={planId}
              canEdit={canAccess(viewer.access, 'projects.edit')}
            />
          </>
        ) : null
      }
    >
      {children}
    </RecordChrome>
  )
}
