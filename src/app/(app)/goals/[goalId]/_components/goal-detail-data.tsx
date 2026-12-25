import { recordDisplayName } from '@/lib/records/display-name'
import { notFound } from 'next/navigation'
import { Suspense } from 'react'

import { toSearchParams } from '@/lib/search-params'
import { ActivityHistory } from '@/features/activity/activity-history'
import { parseActivityParams } from '@/features/activity/activity-params'
import { fromGoalEvent } from '@/features/activity/activity-sources'
import { toActivityEntries } from '@/features/activity/to-activity-entry'
import { GoalDetailView } from '@/app/(app)/goals/[goalId]/_components/goal-detail'
import { goalMetricQuery } from '@/app/(app)/goals/[goalId]/_components/goal-insights'
import { ClientVisibleToggle } from '@/features/collaboration/components/client-visible-toggle'
import { FollowData } from '@/features/collaboration/components/follow-data'
import { PlansData } from '@/features/collaboration/components/plans-data'
import { AiUsageSummary } from '@/features/delivery/components/ai-usage-summary'
import { AttachmentsData } from '@/features/projects/components/attachments-data'
import { GoalComments } from '@/features/projects/components/goal-comments'
import { GoalOwnershipForm } from '@/features/projects/components/goal-ownership-form'
import { GoalCustomFieldsForm } from '@/features/projects/components/goal-custom-fields-form'
import { loadHeadlineMetrics } from '@/features/projects/load-headline-metrics'
import { loadRecordIssues } from '@/features/projects/issues/issue-list-data'
import { GoalIssuesSection } from '@/features/projects/issues/record-issues'
import { loadMemberLabels } from '@/features/projects/member-labels'
import { loadNextIssues } from '@/features/projects/load-next-issues'
import { projects } from '@/lib/clients/projects'
import { GOAL_LOWER } from '@/lib/goal-term'
import { getGoalVisibility, listGoalCommentVisibility } from '@/lib/visibility'
import { Callout } from '@/design-system/data/callout'
import { Spinner } from '@/components/ui/components/spinner'

export async function GoalDetailData({
  orgId,
  goalId,
  searchParams,
  currentUserId,
  canEdit,
  canCreate,
}: {
  orgId: string
  goalId: string
  searchParams: Record<string, string | string[] | undefined>
  currentUserId: string
  canEdit: boolean
  canCreate: boolean
}) {
  const goalWord = GOAL_LOWER
  const workspaceResult = await projects.goals.workspace.retrieve(
    orgId,
    goalId,
    // The section below reads the Issues themselves.
    { limit: 1 }
  )

  if (workspaceResult.error?.code === 'projects/goal-not-found') notFound()
  if (workspaceResult.error || !workspaceResult.data)
    return (
      <Callout
        tone="negative"
        role="alert"
        label={`The ${goalWord} could not be loaded`}
      >
        {workspaceResult.error?.message ??
          `The ${goalWord} could not be loaded.`}
      </Callout>
    )

  const { goal, summary, planning } = workspaceResult.data
  // Server Components evaluate once per request, so capturing request time
  // here is stable; the render-purity rule targets client re-renders.
  // eslint-disable-next-line react-hooks/purity -- request-time capture in Server Component
  const now = Math.floor(Date.now() / 1000)
  const closed = toSearchParams(searchParams)
  const issueRef = closed.get('issue')
  closed.delete('issue')
  const goalPath = `/goals/${encodeURIComponent(goalId)}`
  // The filters keep the rest of the page's URL: the Issue list's own.
  const kept = toSearchParams(searchParams)
  for (const name of ['issue', 'activity', 'actor', 'activityCursor'])
    kept.delete(name)
  const activityParams = parseActivityParams(searchParams)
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
    metrics,
    projectGoals,
    nextIssues,
    linkedTeams,
    issues,
  ] = await Promise.all([
    projects.projects.retrieve(orgId, goal.projectId),
    projects.goals.comments.list(orgId, goal.id),
    projects.goals.events.list(orgId, goal.id, {
      kind: activityParams.kind,
      actor: activityParams.actor,
      limit: 30,
      startingAfter: activityParams.cursor,
    }),
    projects.goals.customFields.list(orgId),
    projects.goals.customFields.values.list(orgId, goal.id),
    loadMemberLabels(orgId),
    canEdit ? getGoalVisibility(orgId, goal.id) : Promise.resolve(null),
    canEdit
      ? listGoalCommentVisibility(orgId, goal.id)
      : Promise.resolve({} as Readonly<Record<string, boolean>>),
    loadHeadlineMetrics(orgId, goalMetricQuery(goal.id)),
    // Child target dates are not in the summary. A failure only drops that check.
    summary?.childGoals.length
      ? projects.goals.list(orgId, goal.projectId)
      : Promise.resolve(null),
    loadNextIssues(orgId, { scope: 'goal', id: goal.id }),
    Promise.resolve()
      .then(() => projects.projectTeams.list(orgId, goal.projectId))
      .catch(() => null),
    loadRecordIssues({ goalId: goal.id }, searchParams),
  ])
  const childIds = new Set(summary?.childGoals.map((child) => child.id))
  const foundChildren = (projectGoals?.data?.data ?? []).filter((item) =>
    childIds.has(item.id)
  )
  // A child that could not be read is unchecked, never reported as on track.
  const childGoalRecords =
    summary && foundChildren.length === childIds.size ? foundChildren : null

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
        <Callout
          tone="negative"
          role="alert"
          label="Some goal details could not be loaded"
        >
          {enrichmentError.message}
        </Callout>
      ) : null}

      <GoalDetailView
        goal={goal}
        previewIssue={previewResult?.data ?? null}
        previewCloseHref={closed.size ? `${goalPath}?${closed}` : goalPath}
        projectName={recordDisplayName(
          project?.name,
          'Project unavailable',
          goal.projectId
        )}
        projectKey={project?.key ?? 'PROJECT'}
        summary={summary}
        issues={
          issues ? (
            <GoalIssuesSection
              issues={issues}
              id="goal-issues"
              title="Issues"
              empty={`No issues are assigned to this ${goalWord} yet`}
            />
          ) : null
        }
        planning={planning}
        metrics={metrics}
        nextIssues={nextIssues}
        childGoalRecords={childGoalRecords}
        now={now}
        activity={
          <ActivityHistory
            href={kept.size ? `${goalPath}?${kept}` : goalPath}
            params={activityParams}
            entries={toActivityEntries(
              (events.data?.data ?? []).map(fromGoalEvent),
              { people: members.labels }
            )}
            nextCursor={
              events.data?.has_more
                ? (events.data.data.at(-1)?.id ?? null)
                : null
            }
            people={members.memberOptions}
            error={events.error?.message}
          />
        }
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
          canEdit ? `/goals/${encodeURIComponent(goal.id)}/edit` : undefined
        }
        cloneHref={
          canCreate ? `/goals/${encodeURIComponent(goal.id)}/clone` : undefined
        }
        aiUsage={
          <Suspense fallback={null}>
            <AiUsageSummary orgId={orgId} scope={{ goalId: goal.id }} />
          </Suspense>
        }
      />

      {canEdit ? (
        <GoalOwnershipForm
          goalId={goal.id}
          teamId={goal.teamId ?? null}
          ownerId={goal.ownerUserId}
          teams={(linkedTeams?.data?.data ?? [])
            .filter(
              ({ team }) =>
                team.status === 'active' && team.accessMode === 'open'
            )
            .map(({ team }) => ({ id: team.id, name: team.name }))}
          people={Object.entries(members.labels).map(([id, name]) => ({
            id,
            name,
          }))}
        />
      ) : goal.teamId ? (
        <p className="text-fg-muted text-small">
          Team owner:{' '}
          {linkedTeams?.data?.data.find(({ team }) => team.id === goal.teamId)
            ?.team.name ?? 'Team assigned'}
        </p>
      ) : null}

      <GoalCustomFieldsForm
        goalId={goal.id}
        fields={fields.data?.data ?? []}
        fieldValues={values.data?.data ?? []}
        canEdit={canEdit}
      />

      <section aria-labelledby="goal-plans">
        <h2 id="goal-plans" className="text-fg text-small mb-2 font-medium">
          Linked plans
        </h2>
        <Suspense
          fallback={
            <p className="text-fg-muted text-small">
              <Spinner aria-label="Loading plans" />
            </p>
          }
        >
          <PlansData
            orgId={orgId}
            projectId={goal.projectId}
            query={{ goalId: goal.id }}
          />
        </Suspense>
      </section>

      <div id="goal-comments" className="scroll-mt-24">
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
      </div>

      <Suspense
        fallback={
          <p className="text-fg-muted text-small">
            <Spinner aria-label="Loading attachments" />
          </p>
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
