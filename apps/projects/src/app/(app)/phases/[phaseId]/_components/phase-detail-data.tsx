import { notFound } from 'next/navigation'
import { Suspense } from 'react'

import { PhaseDetailView } from '@/app/(app)/phases/[phaseId]/_components/phase-detail'
import { ClientVisibleToggle } from '@/features/collaboration/components/client-visible-toggle'
import { FollowData } from '@/features/collaboration/components/follow-data'
import { PlansData } from '@/features/collaboration/components/plans-data'
import { AttachmentsData } from '@/features/projects/components/attachments-data'
import { PhaseComments } from '@/features/projects/components/phase-comments'
import { PhaseCustomFieldsForm } from '@/features/projects/components/phase-custom-fields-form'
import { loadMemberLabels } from '@/features/projects/member-labels'
import { projects } from '@/lib/clients/projects'
import {
  getPhaseVisibility,
  listPhaseCommentVisibility,
} from '@/lib/visibility'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

export async function PhaseDetailData({
  orgId,
  phaseId,
  issueRef,
  currentUserId,
  canEdit,
  canCreate,
}: {
  orgId: string
  phaseId: string
  issueRef?: string
  currentUserId: string
  canEdit: boolean
  canCreate: boolean
}) {
  const workspaceResult = await projects.milestones.workspace.retrieve(
    orgId,
    phaseId,
    { limit: 100 }
  )

  if (workspaceResult.error?.code === 'projects/milestone-not-found') notFound()
  if (workspaceResult.error || !workspaceResult.data)
    return (
      <ProjectsNotice
        title="The phase could not be loaded"
        description={
          workspaceResult.error?.message ?? 'The phase could not be loaded.'
        }
      />
    )

  const { phase, summary, planning } = workspaceResult.data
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
    phaseVisible,
    commentVisibility,
  ] = await Promise.all([
    projects.projects.retrieve(orgId, phase.projectId),
    projects.milestones.comments.list(orgId, phase.id),
    projects.milestones.events.list(orgId, phase.id),
    projects.milestones.customFields.list(orgId),
    projects.milestones.customFields.values.list(orgId, phase.id),
    loadMemberLabels(orgId),
    canEdit ? getPhaseVisibility(orgId, phase.id) : Promise.resolve(null),
    canEdit
      ? listPhaseCommentVisibility(orgId, phase.id)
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
          title="Some phase details could not be loaded"
          description={enrichmentError.message}
        />
      ) : null}

      <PhaseDetailView
        phase={phase}
        previewIssue={previewResult?.data ?? null}
        projectName={project?.name ?? phase.projectId}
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
            subjectType="phase"
            subjectId={phase.id}
          />
        }
        visibilityToggle={
          canEdit && phaseVisible !== null ? (
            <ClientVisibleToggle
              endpoint={`/api/phases/${encodeURIComponent(phase.id)}/visibility`}
              initialVisible={phaseVisible}
              label={phase.name}
            />
          ) : undefined
        }
        editHref={
          canEdit ? `/phases/${encodeURIComponent(phase.id)}/edit` : undefined
        }
        cloneHref={
          canCreate
            ? `/phases/${encodeURIComponent(phase.id)}/clone`
            : undefined
        }
      />

      <PhaseCustomFieldsForm
        phaseId={phase.id}
        fields={fields.data?.data ?? []}
        fieldValues={values.data?.data ?? []}
        canEdit={canEdit}
      />

      <section aria-labelledby="phase-plans">
        <h2 id="phase-plans" className="text-fg mb-2 text-[13.5px] font-medium">
          Linked plans
        </h2>
        <Suspense
          fallback={
            <p className="text-fg-muted text-[12.5px]">Loading plans…</p>
          }
        >
          <PlansData
            orgId={orgId}
            projectId={phase.projectId}
            query={{ phaseId: phase.id }}
          />
        </Suspense>
      </section>

      <PhaseComments
        phaseId={phase.id}
        comments={comments.data?.data ?? []}
        currentUserId={currentUserId}
        userLabels={members.labels}
        canEdit={canEdit}
        clientVisibilityById={commentVisibility}
        commentVisibilityBasePath={`/api/phases/${encodeURIComponent(phase.id)}/comments`}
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
          projectId={phase.projectId}
          resourceType="milestone"
          resourceId={phase.id}
          canEdit={canEdit}
        />
      </Suspense>
    </div>
  )
}
