import { Callout } from '@/design-system/data/callout'
import {
  Page,
  PageBack,
  PageDescription,
  PageHeader,
  PageTitle,
} from '@/design-system/layout/page'
import { MilestonePromotionForm } from '@/features/projects/components/milestone-promotion-form'
import {
  requireAppAccess,
  requireAppPermission,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'

export const metadata = { title: 'Create Project from milestone' }

export default async function PromoteMilestonePage({
  params,
}: {
  params: Promise<{ goalId: string }>
}) {
  await requireAppAccess({ module: 'goals', permission: 'projects.create' })
  await requireAppPermission('projects.edit')
  const { orgId } = await requireProjectsContext()
  const { goalId } = await params
  const result = await projects.projects.previewMilestonePromotion(
    orgId,
    goalId
  )
  return (
    <Page>
      <PageBack
        href={`/goals/${encodeURIComponent(goalId)}`}
        label="Milestone"
      />
      <PageHeader>
        <PageTitle>Create Project from milestone</PageTitle>
        <PageDescription>
          Review the destination and moves before creating anything.
        </PageDescription>
      </PageHeader>
      {result.data ? (
        <MilestonePromotionForm preview={result.data} />
      ) : (
        <Callout role="alert" tone="negative" label="Promotion unavailable">
          {result.error?.message ?? 'A promotion could not be prepared.'}
        </Callout>
      )}
    </Page>
  )
}
