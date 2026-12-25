import { notFound } from 'next/navigation'

import { DocumentTextIcon } from '@/components/ui/icons'
import { RecordDetail } from '@/design-system/adaptive/record-detail/record-detail'
import { IconTile } from '@/design-system/primitives/icon-tile'
import { DeliveryAuthor } from '@/features/delivery/components/delivery-author'
import { formatDateTime } from '@/features/projects/format-date'
import { loadMemberLabels } from '@/features/projects/member-labels'
import { RecordStepper } from '@/features/records/record-stepper'
import { projects } from '@/lib/clients/projects'
import { loadPlan } from '@/lib/records/loaders'

import { planKindLabel } from '../mappers'

/** The plan's header, drawn by its layout. */
export async function PlanRecordHeader({
  orgId,
  projectId,
  planId,
}: {
  orgId: string
  projectId: string
  planId: string
}) {
  const result = await loadPlan(orgId, projectId, planId)
  if (result.error?.code === 'projects/plan-not-found') notFound()
  // The page under this says why the plan could not be read.
  if (result.error || !result.data) return null
  const plan = result.data
  const [members, author] = await Promise.all([
    loadMemberLabels(orgId),
    plan.page.authorExecutionId
      ? projects.delivery.executions.retrieve(
          orgId,
          plan.page.authorExecutionId
        )
      : Promise.resolve(null),
  ])
  return (
    <>
      <RecordStepper
        recordId={plan.id}
        basePath={`/projects/${encodeURIComponent(projectId)}/plans`}
        listLabel="Plans"
        noun="plan"
      />
      <RecordDetail.Header
        media={
          <IconTile tone="violet" variant="solid" size="xl">
            <DocumentTextIcon aria-hidden="true" />
          </IconTile>
        }
        title={plan.title}
        meta={[
          planKindLabel(plan.kind),
          <DeliveryAuthor
            key="author"
            execution={author?.data ?? null}
            executionId={plan.page.authorExecutionId}
            userId={plan.page.authorUserId}
            userLabels={members.labels}
          />,
          `Updated ${formatDateTime(plan.updatedAt)}`,
        ]}
      />
    </>
  )
}
