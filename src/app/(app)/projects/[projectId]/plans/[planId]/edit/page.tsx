import Link from 'next/link'
import { Suspense } from 'react'
import { PlanData } from '@/features/collaboration/components/plans-data'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import {
  Page,
  PageBack,
  PageHeader,
  PageTitle,
} from '@/design-system/layout/page'
import { Skeleton } from '@/design-system/data/skeleton'

export const metadata = { title: 'Edit plan' }
export default async function EditPlanPage({
  params,
}: {
  params: Promise<{ projectId: string; planId: string }>
}) {
  await requireAppAccess({ module: 'delivery', permission: 'projects.edit' })
  const { orgId, userId } = await requireProjectsContext()
  const { projectId, planId } = await params
  const planHref = `/projects/${encodeURIComponent(projectId)}/plans/${encodeURIComponent(planId)}`
  return (
    <Page>
      <PageBack href={planHref} label="Plan" />
      <PageHeader>
        <p className="text-fg-muted text-caption font-medium max-md:hidden">
          <Link href={planHref} className="hover:text-fg">
            Plan
          </Link>
        </p>
        <PageTitle>Edit plan</PageTitle>
      </PageHeader>
      <Suspense
        fallback={
          <div role="status" aria-label="Loading editor">
            <Skeleton className="h-64" />
          </div>
        }
      >
        <PlanData
          orgId={orgId}
          userId={userId}
          projectId={projectId}
          planId={planId}
          canEdit
          editing
        />
      </Suspense>
    </Page>
  )
}
