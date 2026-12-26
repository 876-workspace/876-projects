import type { Metadata } from 'next'
import { projectMetadata } from '@/lib/metadata/record-titles'
import { Suspense } from 'react'

import { GanttData } from '@/features/projects/components/gantt-data'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import {
  Page,
  PageDescription,
  PageHeader,
  PageTitle,
} from '@/design-system/layout/page'
import { Skeleton } from '@/design-system/data/skeleton'

export async function generateMetadata({
  params,
}: {
  params: Promise<{ projectId: string }>
}): Promise<Metadata> {
  return projectMetadata(params, 'Gantt')
}

type Props = {
  params: Promise<{ projectId: string }>
  searchParams: Promise<{ baselineId?: string }>
}

export default async function ProjectGanttPage({
  params,
  searchParams,
}: Props) {
  await requireAppAccess({ module: 'projects', permission: 'projects.view' })
  const { orgId } = await requireProjectsContext()
  const { projectId } = await params
  const { baselineId } = await searchParams

  return (
    <Page>
      <PageHeader>
        <PageTitle>Gantt</PageTitle>
        <PageDescription>
          Advisory schedule — dragging updates that work item&apos;s planned
          dates only.
        </PageDescription>
      </PageHeader>
      <Suspense fallback={<Skeleton className="h-80 w-full" />}>
        <GanttData
          orgId={orgId}
          projectId={projectId}
          baselineId={baselineId}
        />
      </Suspense>
    </Page>
  )
}
