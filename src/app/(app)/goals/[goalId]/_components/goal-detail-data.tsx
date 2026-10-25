import { notFound } from 'next/navigation'
import { Suspense } from 'react'

import { GoalDetailView } from '@/app/(app)/goals/[goalId]/_components/goal-detail'
import { ClientVisibleToggle } from '@/features/collaboration/components/client-visible-toggle'
import { FollowData } from '@/features/collaboration/components/follow-data'
import { PlansData } from '@/features/collaboration/components/plans-data'
import { AttachmentsData } from '@/features/projects/components/attachments-data'
import { GoalComments } from '@/features/projects/components/goal-comments'
import { GoalCustomFieldsForm } from '@/features/projects/components/goal-custom-fields-form'
import { loadMemberLabels } from '@/features/projects/member-labels'
import { projects } from '@/lib/clients/projects'
import { GOAL_LOWER } from '@/lib/goal-term'
import {
  getGoalVisibility,
  listGoalCommentVisibility,
} from '@/lib/visibility'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

export async function GoalDetailData({
  orgId,
  goalId,
  issueRef,
  currentUserId,
  canEdit,
  canCreate,
}: {
  orgId: string
  goalId: string
  issueRef?: string
  currentUserId: string
  canEdit: boolean
  canCreate: boolean
}) {
  const goalWord = GOAL_LOWER
  const workspaceResult = await projects.goals.workspace.retrieve(
    orgId,
    goalId,
    { limit: 100 }
  )

  if (workspaceResult.error?.code === 'projects/goal-not-found') notFound()
  if (workspaceResult.error || !workspaceResult.data)
    return (
      <ProjectsNotice
        title={`The ${goalWord} could not be loaded`}
        description={
          workspaceResult.error?.message ??
          `The ${goalWord} could not be loaded.`
        }
      />
    )

  const { goal, summary, planning } = workspaceResult.data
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
    goalVisible,
    commentVisibility,
  ] = await Promise.all([
    projects.projects.retrieve(orgId, goal.projectId),
    projects.goals.comments.list(orgId, goal.id),
    projects.goals.events.list(orgId, goal.id),
    projects.goals.customFields.list(orgId),
    projects.goals.customFields.values.list(orgId, goal.id),
    loadMemberLabels(orgId),
    canEdit
      ? getGoalVisibility(orgId, goal.id)
      : Promise.resolve(null),
    canEdit
      ? listGoalCommentVisibility(orgId, goal.id)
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
          title="Some goal details could not be loaded"
          description={enrichmentError.message}
        />
      ) : null}

      <GoalDetailView
        goal={goal}

        previewIssue={previewResult?.data ?? null}
        projectName={project?.name ?? goal.projectId}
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
            subjectType="goal"
            subjectId={goal.id}
          />
        }
        visibilityToggle={
          canEdit && goalVisible !== null ? (
            <ClientVisibleToggle
              endpoint={`/api/goals/${encodeURIComponent(goal.id)}/visibility`}
              initialVisible={goalVisible}
              label={goal.name}
            />
          ) : undefined
        }
        editHref={
          canEdit
            ? `/goals/${encodeURIComponent(goal.id)}/edit`
            : undefined
        }
        cloneHref={
          canCreate
            ? `/goals/${encodeURIComponent(goal.id)}/clone`
            : undefined
        }
      />

      <GoalCustomFieldsForm
        goalId={goal.id}
        fields={fields.data?.data ?? []}
        fieldValues={values.data?.data ?? []}
        canEdit={canEdit}
      />

      <section aria-labelledby="goal-plans">
        <h2
          id="goal-plans"
          className="text-fg text-small mb-2 font-medium"
        >
          Linked plans
        </h2>
        <Suspense
          fallback={<p className="text-fg-muted text-small">Loading plans…</p>}
        >
          <PlansData
            orgId={orgId}
            projectId={goal.projectId}
            query={{ goalId: goal.id }}
          />
        </Suspense>
      </section>

      <GoalComments
        goalId={goal.id}
        comments={comments.data?.data ?? []}
        currentUserId={currentUserId}
        userLabels={members.labels}
        canEdit={canEdit}
        clientVisibilityById={commentVisibility}
        commentVisibilityBasePath={`/api/goals/${encodeURIComponent(goal.id)}/comments`}
        canToggleClientVisibility={canEdit}
      />

      <Suspense
        fallback={
          <p className="text-fg-muted text-small">Loading attachments…</p>
        }
      >
        <AttachmentsData
          orgId={orgId}
          userId={currentUserId}
          projectId={goal.projectId}
          resourceType="goal"
          resourceId={goal.id}
          canEdit={canEdit}
        />
      </Suspense>
    </div>
  )
}
