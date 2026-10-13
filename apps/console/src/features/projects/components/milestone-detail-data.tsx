import { AppError } from '@876/ui/app-error'
import { MilestoneDetail } from '@876/projects-ui/milestone-detail'
import { notFound } from 'next/navigation'

import { projects } from '@/lib/clients/projects'

/**
 * The data half of the Milestone detail, shared by every host. Read-only: no
 * edit/clone affordances, so `editHref`/`cloneHref` stay unset.
 */
export async function MilestoneDetailData({
  organizationId,
  milestoneId,
}: {
  organizationId: string
  milestoneId: string
}) {
  const milestoneResult = await projects.milestones.retrieve(
    organizationId,
    milestoneId
  )

  if (milestoneResult.error?.code === 'projects/milestone-not-found') notFound()

  if (milestoneResult.error || !milestoneResult.data) {
    return (
      <AppError
        title="Milestone could not be loaded"
        error={milestoneResult.error}
        variant="banner"
        showCode
      />
    )
  }

  const milestone = milestoneResult.data
  const [
    projectResult,
    summaryResult,
    commentsResult,
    eventsResult,
    fieldsResult,
    valuesResult,
  ] = await Promise.all([
    projects.projects.retrieve(organizationId, milestone.projectId),
    projects.milestones.summary.retrieve(organizationId, milestone.id),
    projects.milestones.comments.list(organizationId, milestone.id),
    projects.milestones.events.list(organizationId, milestone.id),
    projects.milestones.customFields.list(organizationId),
    projects.milestones.customFields.values.list(organizationId, milestone.id),
  ])

  const enrichmentError =
    projectResult.error ??
    summaryResult.error ??
    commentsResult.error ??
    eventsResult.error ??
    fieldsResult.error ??
    valuesResult.error

  return (
    <div className="space-y-6">
      {enrichmentError ? (
        <AppError
          title="Some milestone details could not be loaded"
          error={enrichmentError}
          variant="banner"
          showCode
        />
      ) : null}
      <MilestoneDetail
        milestone={milestone}
        project={projectResult.data}
        summary={summaryResult.data}
        events={eventsResult.data?.data ?? []}
        fields={fieldsResult.data?.data ?? []}
        fieldValues={valuesResult.data?.data ?? []}
      />
    </div>
  )
}
