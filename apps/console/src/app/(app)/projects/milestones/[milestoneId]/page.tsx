import { Page } from '@876/ui/page'
import { Skeleton } from '@876/ui/skeleton'
import type { Metadata } from 'next'
import { Suspense } from 'react'

import { MilestoneDetailData } from '@/features/projects/components/milestone-detail-data'
import { projects } from '@/lib/clients/projects'

import { requirePlatformProjectsOrgId } from '../../_lib/base'

type Props = { params: Promise<{ milestoneId: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { milestoneId } = await params
  const organizationId = await requirePlatformProjectsOrgId()

  const result = await projects.milestones.retrieve(organizationId, milestoneId)
  if (!result.data) return { title: 'Milestone' }

  return { title: `${result.data.name} • Milestones` }
}

export default async function PlatformMilestoneDetailPage({ params }: Props) {
  const { milestoneId } = await params

  return (
    <Page>
      <Suspense fallback={<MilestoneDetailFallback />}>
        <MilestoneDetailSection milestoneId={milestoneId} />
      </Suspense>
    </Page>
  )
}

async function MilestoneDetailSection({
  milestoneId,
}: {
  milestoneId: string
}) {
  const organizationId = await requirePlatformProjectsOrgId()

  return (
    <MilestoneDetailData
      organizationId={organizationId}
      milestoneId={milestoneId}
    />
  )
}

function MilestoneDetailFallback() {
  return (
    <div className="space-y-6">
      <Skeleton className="h-7 w-64" />
      <Skeleton className="h-4 w-96" />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Skeleton className="h-40 rounded-lg" />
          <Skeleton className="h-64 rounded-lg" />
        </div>
        <Skeleton className="h-72 rounded-lg" />
      </div>
    </div>
  )
}
