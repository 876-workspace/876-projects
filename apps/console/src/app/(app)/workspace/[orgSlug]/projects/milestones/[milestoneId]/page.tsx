import { Skeleton } from '@876/ui/skeleton'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { Suspense } from 'react'

import { MilestoneDetailData } from '@/features/projects/components/milestone-detail-data'
import { projects } from '@/lib/clients/projects'

import { resolveOrg } from '@/features/orgs/org-data'

type Props = {
  params: Promise<{ orgSlug: string; milestoneId: string }>
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { orgSlug, milestoneId } = await params
  const org = await resolveOrg(orgSlug)
  if (!org) return { title: 'Milestone' }

  const result = await projects.milestones.retrieve(org.id, milestoneId)
  if (!result.data) return { title: 'Milestone' }

  return { title: `${result.data.name} • Milestones - Organizations` }
}

export default async function OrganizationMilestoneDetailPage({
  params,
}: Props) {
  const { orgSlug, milestoneId } = await params
  const org = await resolveOrg(orgSlug)
  if (!org) notFound()

  return (
    <Suspense fallback={<MilestoneDetailFallback />}>
      <MilestoneDetailData organizationId={org.id} milestoneId={milestoneId} />
    </Suspense>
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
