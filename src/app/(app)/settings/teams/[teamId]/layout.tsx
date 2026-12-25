import { Suspense, type ReactNode } from 'react'

import { Skeleton } from '@/design-system/data/skeleton'
import { RecordChrome } from '@/features/records/record-chrome'
import { recordViewer } from '@/lib/records/access'

import { TeamRecordHeader } from './_components/team-record-header'

export default async function TeamLayout({
  children,
  params,
}: {
  children: ReactNode
  params: Promise<{ teamId: string }>
}) {
  const [{ teamId }, viewer] = await Promise.all([
    params,
    recordViewer({ permission: 'projects.view' }),
  ])
  return (
    <RecordChrome
      key={teamId}
      kind="team"
      header={
        viewer ? (
          <Suspense fallback={<Skeleton className="h-20" />}>
            <TeamRecordHeader orgId={viewer.orgId} teamId={teamId} />
          </Suspense>
        ) : null
      }
    >
      {children}
    </RecordChrome>
  )
}
