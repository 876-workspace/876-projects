import { Suspense, type ReactNode } from 'react'

import { Skeleton } from '@/design-system/data/skeleton'
import { RecordChrome } from '@/features/records/record-chrome'
import { canAccess, canAccessModule } from '@/lib/auth/access-context'
import { recordViewer } from '@/lib/records/access'

import { ProjectRecordHeader } from './_components/project-record-header'
import { ProjectTabsData } from './_components/project-tabs'

export default async function ProjectLayout({
  children,
  params,
}: {
  children: ReactNode
  params: Promise<{ projectId: string }>
}) {
  const [{ projectId }, viewer] = await Promise.all([
    params,
    recordViewer({ module: 'projects', permission: 'projects.view' }),
  ])
  return (
    <RecordChrome
      key={projectId}
      kind="project"
      header={
        viewer ? (
          <>
            <Suspense fallback={<Skeleton className="h-24" />}>
              <ProjectRecordHeader
                orgId={viewer.orgId}
                projectId={projectId}
                canEdit={canAccess(viewer.access, 'projects.edit')}
                canViewIssues={
                  canAccessModule(viewer.access, 'issues') &&
                  canAccess(viewer.access, 'issues.view')
                }
              />
            </Suspense>
            <Suspense fallback={<Skeleton className="h-11" />}>
              <ProjectTabsData
                projectId={projectId}
                orgId={viewer.orgId}
                roleKeys={viewer.access.permissions}
              />
            </Suspense>
          </>
        ) : null
      }
    >
      {children}
    </RecordChrome>
  )
}
