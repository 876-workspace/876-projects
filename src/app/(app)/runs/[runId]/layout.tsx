import { Suspense, type ReactNode } from 'react'

import { Skeleton } from '@/design-system/data/skeleton'
import { RunRecordHeader } from '@/features/delivery/components/run-record-header'
import { RunSectionTabs } from '@/features/delivery/components/run-section-tabs'
import { RecordChrome } from '@/features/records/record-chrome'
import { canAccess, canAccessModule } from '@/lib/auth/access-context'
import { recordViewer } from '@/lib/records/access'

export default async function RunLayout({
  children,
  params,
}: {
  children: ReactNode
  params: Promise<{ runId: string }>
}) {
  const [{ runId }, viewer] = await Promise.all([
    params,
    recordViewer({ module: 'delivery', permission: 'delivery.view' }),
  ])
  return (
    <RecordChrome
      key={runId}
      kind="run"
      header={
        viewer ? (
          <>
            <Suspense fallback={<Skeleton className="h-24" />}>
              <RunRecordHeader
                orgId={viewer.orgId}
                runId={runId}
                canFinalize={canAccess(viewer.access, 'issues.edit')}
                canViewDocs={
                  canAccessModule(viewer.access, 'projects') &&
                  canAccess(viewer.access, 'projects.view')
                }
              />
            </Suspense>
            <RunSectionTabs
              runId={runId}
              canViewTranscripts={canAccess(
                viewer.access,
                'delivery.transcripts'
              )}
            />
          </>
        ) : null
      }
    >
      {children}
    </RecordChrome>
  )
}
