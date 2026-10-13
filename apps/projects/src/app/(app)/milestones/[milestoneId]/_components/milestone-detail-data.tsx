import { notFound } from 'next/navigation'
import { Suspense } from 'react'

import { MilestoneDetailView } from '@/app/(app)/milestones/[milestoneId]/_components/milestone-detail'
import { ClientVisibleToggle } from '@/features/collaboration/components/client-visible-toggle'
import { FollowData } from '@/features/collaboration/components/follow-data'
import { PlansData } from '@/features/collaboration/components/plans-data'
import { AttachmentsData } from '@/features/projects/components/attachments-data'
import { MilestoneComments } from '@/features/projects/components/milestone-comments'
import { MilestoneCustomFieldsForm } from '@/features/projects/components/milestone-custom-fields-form'
import { loadMemberLabels } from '@/features/projects/member-labels'
import { projects } from '@/lib/clients/projects'
import { termLabel } from '@876/projects/vocabulary'
import {
  getMilestoneVisibility,
  listMilestoneCommentVisibility,
} from '@/lib/visibility'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

export async function MilestoneDetailData({
  orgId,
  milestoneId,
  issueRef,
  currentUserId,
  canEdit,
  canCreate,
}: {
  orgId: string
  milestoneId: string
  issueRef?: string
  currentUserId: string
  canEdit: boolean
  canCreate: boolean
}) {
  const milestoneWord = termLabel('milestone').toLowerCase()
  const workspaceResult = await projects.milestones.workspace.retrieve(
    orgId,
    milestoneId,
    { limit: 100 }
  )

  if (workspaceResult.error?.code === 'projects/milestone-not-found') notFound()
  if (workspaceResult.error || !workspaceResult.data)
    return (
      <ProjectsNotice
        title={`The ${milestoneWord} could not be loaded`}
        description={
          workspaceResult.error?.message ??
          `The ${milestoneWord} could not be loaded.`
        }
      />
    )

  const { milestone, summary, planning } = workspaceResult.data
  const previewResult = issueRef
    ? await projects.issues.retrieve(orgId, issueRef)
    : null
  const [
    projectResult,
    comments,
    events,
    fields,
    values,
    members,
    milestoneVisible,
    commentVisibility,
  ] = await Promise.all([
    projects.projects.retrieve(orgId, milestone.projectId),
    projects.milestones.comments.list(orgId, milestone.id),
    projects.milestones.events.list(orgId, milestone.id),
    projects.milestones.customFields.list(orgId),
    projects.milestones.customFields.values.list(orgId, milestone.id),
    loadMemberLabels(orgId),
    canEdit
      ? getMilestoneVisibility(orgId, milestone.id)
      : Promise.resolve(null),
    canEdit
      ? listMilestoneCommentVisibility(orgId, milestone.id)
      : Promise.resolve({} as Readonly<Record<string, boolean>>),
  ])

  const enrichmentError =
    projectResult.error ??
    comments.error ??
    events.error ??
    fields.error ??
    values.error ??
    members.error

  const project = projectResult.data ?? null

  return (
    <div className="flex flex-col gap-4">
      {enrichmentError ? (
        <ProjectsNotice
          title="Some milestone details could not be loaded"
          description={enrichmentError.message}
        />
      ) : null}

      <MilestoneDetailView
        milestone={milestone}

        previewIssue={previewResult?.data ?? null}
        projectName={project?.name ?? milestone.projectId}
        projectKey={project?.key ?? 'PROJECT'}
        summary={summary}
        issues={workspaceResult.data.issues.items}
        planning={planning}
        events={events.data?.data ?? []}
        fields={fields.data?.data ?? []}
        fieldValues={values.data?.data ?? []}
        ownerLabels={members.labels}
        follow={
          <FollowData
            orgId={orgId}
            userId={currentUserId}
            subjectType="milestone"
            subjectId={milestone.id}
          />
        }
        visibilityToggle={
          canEdit && milestoneVisible !== null ? (
            <ClientVisibleToggle
              endpoint={`/api/milestones/${encodeURIComponent(milestone.id)}/visibility`}
              initialVisible={milestoneVisible}
              label={milestone.name}
            />
          ) : undefined
        }
        editHref={
          canEdit
            ? `/milestones/${encodeURIComponent(milestone.id)}/edit`
            : undefined
        }
        cloneHref={
          canCreate
            ? `/milestones/${encodeURIComponent(milestone.id)}/clone`
            : undefined
        }
      />

      <MilestoneCustomFieldsForm
        milestoneId={milestone.id}
        fields={fields.data?.data ?? []}
        fieldValues={values.data?.data ?? []}
        canEdit={canEdit}
      />

      <section aria-labelledby="milestone-plans">
        <h2
          id="milestone-plans"
          className="text-fg mb-2 text-[13.5px] font-medium"
        >
          Linked plans
        </h2>
        <Suspense
          fallback={
            <p className="text-fg-muted text-[12.5px]">Loading plans…</p>
          }
        >
          <PlansData
            orgId={orgId}
            projectId={milestone.projectId}
            query={{ milestoneId: milestone.id }}
          />
        </Suspense>
      </section>

      <MilestoneComments
        milestoneId={milestone.id}
        comments={comments.data?.data ?? []}
        currentUserId={currentUserId}
        userLabels={members.labels}
        canEdit={canEdit}
        clientVisibilityById={commentVisibility}
        commentVisibilityBasePath={`/api/milestones/${encodeURIComponent(milestone.id)}/comments`}
        canToggleClientVisibility={canEdit}
      />

      <Suspense
        fallback={
          <p className="text-fg-muted text-[12.5px]">Loading attachments…</p>
        }
      >
        <AttachmentsData
          orgId={orgId}
          userId={currentUserId}
          projectId={milestone.projectId}
          resourceType="milestone"
          resourceId={milestone.id}
          canEdit={canEdit}
        />
      </Suspense>
    </div>
  )
}
