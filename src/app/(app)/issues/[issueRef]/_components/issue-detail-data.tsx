import { ExternalTrackingData } from '@/features/projects/components/external-tracking-data'
import { LinkedDocumentsData } from '@/features/delivery/components/linked-documents-data'
import { loadModelUsage } from '@/features/usage/load-work-usage'
import { WorkUsageData } from '@/features/usage/work-usage-data'
import { notFound, redirect } from 'next/navigation'
import { Suspense } from 'react'

import { ConsolidatedIssueEvidence } from '@/features/projects/components/consolidated-issue-evidence'
import { AttachmentsData } from '@/features/projects/components/attachments-data'
import { IssueAcceptanceCriteriaData } from '@/features/projects/components/issue-acceptance-criteria-data'
import { IssueDevelopmentLinksData } from '@/features/projects/components/issue-development-links-data'
import { ActivityHistory } from '@/features/activity/activity-history'
import {
  activityHref,
  type ActivityParams,
} from '@/features/activity/activity-params'
import { fromIssueEvent } from '@/features/activity/activity-sources'
import { RecentActivity } from '@/features/activity/recent-activity'
import { toActivityEntries } from '@/features/activity/to-activity-entry'
import { IssueCommentsLoader } from '@/features/projects/components/issue-comments-loader'
import { IssueLinksData } from '@/features/projects/components/issue-links-data'
import { IssuePlannedSchedulePanel } from '@/features/projects/components/issue-planned-schedule-panel'
import { RemindersData } from '@/features/projects/components/reminders-data'
import { IssueTracesToData } from '@/features/projects/traces/issue-traces-to-data'
import { issueEventExecutionId } from '@/features/projects/activity-agent'
import { loadActivityAgentMap } from '@/features/projects/load-activity-agents'
import { loadMemberLabels } from '@/features/projects/member-labels'
import { projects } from '@/lib/clients/projects'
import {
  loadIssue,
  loadIssueComments,
  loadSubIssues,
  loadWorkflowStates,
} from '@/lib/records/loaders'

import { IssueHandoffData } from './issue-handoff-data.js'
import { IssueDeliveryProjectionData } from './issue-delivery-projection-data.js'
import { IssueImplementationData } from './issue-implementation-data.js'
import { IssueMetaRail } from './issue-meta-rail.js'
import { IssueDuplicateNotices } from './issue-duplicate-notices.js'
import { IssueOverview } from './issue-overview.js'
import { IssueDetailsRail } from './issue-details-rail.js'
import { IssueWorkPanel } from './issue-work-panel.js'
import type { IssuePageSection } from './issue-route-page.js'
import { Callout } from '@/design-system/data/callout'
import { Skeleton } from '@/design-system/data/skeleton'
import { Spinner } from '@/components/ui/components/spinner'

export async function IssueDetailData({
  orgId,
  userId,
  canEdit,
  canCreateFromSelection = false,
  canToggleVisibility,
  canViewDelivery,
  canViewDocs = false,
  issueRef,
  section,
  activity = { kind: 'all' },
}: {
  orgId: string
  userId: string
  canEdit: boolean
  canCreateFromSelection?: boolean
  canToggleVisibility: boolean
  canViewDelivery: boolean
  canViewDocs?: boolean
  issueRef: string
  section: IssuePageSection
  activity?: ActivityParams
}) {
  const decodedIssueRef = decodeURIComponent(issueRef)
  const issuePromise = loadIssue(orgId, decodedIssueRef)
  const fieldsPromise = projects.customFields.list(orgId)
  const membersPromise = loadMemberLabels(orgId)
  const issueResult = await issuePromise
  if (issueResult.error?.code === 'projects/issue-not-found') notFound()
  if (issueResult.error || !issueResult.data)
    return (
      <Callout
        tone="negative"
        role="alert"
        label="The issue could not be loaded"
      >
        {issueResult.error?.message ?? 'The issue could not be loaded.'}
      </Callout>
    )

  const issue = issueResult.data
  const statesPromise = loadWorkflowStates(orgId, issue.teamId ?? undefined)
  const canUseDelivery = canViewDelivery && issue.projectId !== null
  if (section === 'delivery' && !canUseDelivery)
    redirect(`/issues/${encodeURIComponent(issue.identifier)}`)

  const subIssuesPromise = loadSubIssues(orgId, issue.id)
  const commentsPromise = loadIssueComments(orgId, issue.id)
  // The overview shows the newest changes; comments have their own thread.
  const recentEventsPromise =
    section === 'overview'
      ? projects.issues.events.list(orgId, issue.identifier, {
          kind: 'changes',
          limit: 5,
        })
      : Promise.resolve(null)
  const parentPromise = issue.parentIssueId
    ? loadIssue(orgId, issue.parentIssueId)
    : Promise.resolve({ data: null, error: null })
  const typesPromise = projects.workItemTypes.list(orgId)
  const releasesPromise =
    issue.typeKey === 'bug' && issue.projectId
      ? projects.releases.list(orgId, issue.projectId, { limit: 50 })
      : Promise.resolve(null)
  const [
    fieldsResult,
    membersResult,
    subIssuesResult,
    parentResult,
    statesResult,
    commentsResult,
    recentEventsResult,
    releasesResult,
    typesResult,
  ] = await Promise.all([
    fieldsPromise,
    membersPromise,
    subIssuesPromise,
    parentPromise,
    statesPromise,
    commentsPromise,
    recentEventsPromise,
    releasesPromise,
    typesPromise,
  ])
  const creatorExecutionId =
    canUseDelivery && issue.creatorActorType === 'agent'
      ? issue.creatorActorId
      : null
  const agentActors = await loadActivityAgentMap(orgId, [
    ...(recentEventsResult?.data?.data ?? []).map(issueEventExecutionId),
    creatorExecutionId,
  ])
  const creatorAgentLabel = creatorExecutionId
    ? agentActors[creatorExecutionId]?.label
    : null
  const enrichmentError =
    fieldsResult.error ??
    membersResult.error ??
    subIssuesResult.error ??
    parentResult.error ??
    statesResult.error
  const detailProps = {
    issue,
    parentIssue: parentResult.data,
    subIssues: subIssuesResult.data?.data ?? [],
    customFields: fieldsResult.data?.data ?? [],
    userLabels: membersResult.labels,
    issuesHref: '/issues',
    projectHref: issue.projectId ? `/projects/${issue.projectId}` : undefined,
    typeOptions: (typesResult.data?.data ?? []).map((type) => ({
      key: type.key,
      name: type.name,
    })),
    releaseOptions: (releasesResult?.data?.data ?? []).map((release) => ({
      id: release.id,
      projectId: release.projectId,
      name: release.name,
      version: release.version,
    })),
  }
  const editHref = `/issues/${issue.identifier}/edit`

  return (
    <div className="w-full" data-issue-view>
      {enrichmentError ? (
        <div className="pt-3">
          <Callout
            tone="negative"
            role="alert"
            label="Some issue details could not be loaded"
          >
            {enrichmentError.message}
          </Callout>
        </div>
      ) : null}
      <div
        className={`mt-4 min-w-0 ${section === 'overview' ? 'grid grid-cols-1 items-start gap-4 min-[901px]:grid-cols-[minmax(0,1fr)_280px] min-[901px]:gap-6 min-[1101px]:grid-cols-[minmax(0,1fr)_320px]' : 'block'}`}
      >
        <main className="min-w-0 outline-none">
          {section === 'overview' ? (
            <>
              <Suspense fallback={null}>
                <IssueDuplicateNotices
                  orgId={orgId}
                  issueRef={issue.identifier}
                />
              </Suspense>
              <IssueOverview
                {...detailProps}

                editHref={editHref}
                selectionActor={
                  canCreateFromSelection && issue.archivedAt == null
                    ? { organizationId: orgId, viewerId: userId }
                    : undefined
                }
                canEdit={canEdit}
                acceptanceCriteria={
                  <Suspense
                    fallback={
                      <div className="space-y-3">
                        <Skeleton className="h-4 w-36" />
                        <Skeleton className="h-24 w-full" />
                      </div>
                    }
                  >
                    <IssueAcceptanceCriteriaData
                      orgId={orgId}
                      issueId={issue.id}
                      userLabels={membersResult.labels}
                    />
                  </Suspense>
                }
              />
              {issue.projectId ? (
                <Suspense fallback={null}>
                  <div className="mt-4">
                    <IssueTracesToData
                      orgId={orgId}
                      issueId={issue.id}
                      projectId={issue.projectId}
                    />
                  </div>
                </Suspense>
              ) : null}
              <RecentActivity
                href={activityHref(
                  `/issues/${encodeURIComponent(issue.identifier)}/activity`,
                  { kind: 'all', context: activity.context }
                )}
                entries={toActivityEntries(
                  (recentEventsResult?.data?.data ?? []).map((event) =>
                    fromIssueEvent(event, issue.identifier)
                  ),
                  { people: membersResult.labels, agents: agentActors }
                )}
                error={recentEventsResult?.error?.message}
              />
              <div className="mt-6">
                <IssueCommentsLoader
                  orgId={orgId}
                  issueRef={issue.identifier}
                  currentUserId={userId}
                  canToggleClientVisibility={canToggleVisibility}
                  userLabels={membersResult.labels}
                  initialComments={
                    commentsResult.error
                      ? undefined
                      : (commentsResult.data?.data ?? [])
                  }
                />
              </div>
              {canViewDocs && issue.projectId ? (
                <Suspense
                  fallback={
                    <p className="text-fg-muted text-small mt-4">
                      <Spinner aria-label="Loading documents" />
                    </p>
                  }
                >
                  <div className="mt-4">
                    <LinkedDocumentsData
                      orgId={orgId}
                      projectId={issue.projectId}
                      issueId={issue.id}
                    />
                  </div>
                </Suspense>
              ) : null}
            </>
          ) : null}
          {section === 'delivery' && canViewDelivery ? (
            <Suspense
              fallback={
                <div className="space-y-3">
                  <Skeleton className="h-5 w-40" />
                  <Skeleton className="h-40 w-full" />
                </div>
              }
            >
              <IssueDeliverySections
                orgId={orgId}
                issueRef={issue.identifier}
              />
            </Suspense>
          ) : null}
          {section === 'discussion' ? (
            <Suspense
              fallback={
                <div className="space-y-3">
                  <Skeleton className="h-16 w-full" />
                  <Skeleton className="h-16 w-full" />
                </div>
              }
            >
              <IssueCommentsLoader
                orgId={orgId}
                issueRef={issue.identifier}
                currentUserId={userId}
                canToggleClientVisibility={canToggleVisibility}
                userLabels={membersResult.labels}
                initialComments={
                  commentsResult.error
                    ? undefined
                    : (commentsResult.data?.data ?? [])
                }
              />
            </Suspense>
          ) : null}
          {section === 'activity' ? (
            <Suspense
              fallback={
                <div className="space-y-3">
                  <Skeleton className="h-8 w-full" />
                  <Skeleton className="h-8 w-full" />
                  <Skeleton className="h-8 w-full" />
                </div>
              }
            >
              <IssueActivityData
                orgId={orgId}
                issueRef={issue.identifier}
                params={activity}
              />
            </Suspense>
          ) : null}
          {section === 'files' ? (
            <Suspense
              fallback={
                <div className="space-y-3">
                  <Skeleton className="h-12 w-full" />
                  <Skeleton className="h-12 w-full" />
                </div>
              }
            >
              <ConsolidatedIssueEvidence
                orgId={orgId}
                userId={userId}
                issueId={issue.id}
              />
              <AttachmentsData
                orgId={orgId}
                userId={userId}
                projectId={issue.projectId}
                resourceType="issue"
                resourceId={issue.id}
                canEdit={canEdit}
              />
            </Suspense>
          ) : null}
        </main>
        <IssueDetailsRail
          showDesktop={section === 'overview'}
          details={
            <IssueMetaRail
              {...detailProps}
              creatorAgentLabel={creatorAgentLabel}
              assigneeOptions={membersResult.memberOptions}
              editable={{
                canEdit,
                issueRef: issue.identifier,
                revision: issue.revision,
                currentUserId: userId,
              }}
              externalTracking={
                <Suspense
                  fallback={
                    <span className="text-fg-muted text-caption">
                      <Spinner />
                    </span>
                  }
                >
                  {issue.projectId ? (
                    <ExternalTrackingData
                      orgId={orgId}
                      issueRef={issue.identifier}
                      projectId={issue.projectId}
                      title={issue.title}
                      canEdit={canEdit}
                      internalTypeKey={issue.typeKey}
                    />
                  ) : null}
                </Suspense>
              }
            />
          }
        >
          <IssueWorkPanel
            issue={issue}
            parentIssue={parentResult.data}
            subIssues={subIssuesResult.data?.data ?? []}
            canEdit={canEdit}
          />
          <Suspense
            fallback={
              <div className="space-y-2 px-3.5 py-3">
                <Skeleton className="h-4 w-24" />
                <Skeleton className="h-16 w-full" />
              </div>
            }
          >
            <IssueLinksData
              orgId={orgId}
              issueRef={issue.identifier}
              canEdit={canEdit}
            />
          </Suspense>
          <IssuePlannedSchedulePanel
            issueRef={issue.identifier}
            canEdit={canEdit}
            plannedStartDate={issue.plannedStartDate}
            plannedFinishDate={issue.plannedFinishDate}
            plannedDurationMinutes={issue.plannedDurationMinutes}
            percentComplete={issue.percentComplete}
          />
          <Suspense
            fallback={
              <div className="border-line border-t px-3.5 py-3">
                <Skeleton className="h-8 w-full" />
              </div>
            }
          >
            <IssueDevelopmentLinksData
              orgId={orgId}
              issueRef={issue.identifier}
            />
          </Suspense>
          {canViewDelivery ? (
            <Suspense fallback={null}>
              <WorkUsageData
                orgId={orgId}
                projectId={issue.projectId}
                usage={loadModelUsage(orgId, { issueId: issue.id })}
                variant="section"
              />
            </Suspense>
          ) : null}
          <Suspense
            fallback={
              <div className="text-fg-muted text-small px-3.5 py-3">
                <Spinner aria-label="Loading reminders" />
              </div>
            }
          >
            <RemindersData
              orgId={orgId}
              userId={userId}
              target={{ issueId: issue.id }}
              canEdit={canEdit}
            />
          </Suspense>
        </IssueDetailsRail>
      </div>
    </div>
  )
}

function IssueDeliverySections({
  orgId,
  issueRef,
}: {
  orgId: string
  issueRef: string
}) {
  const projection = projects.delivery.issueProjection.forIssue(orgId, issueRef)
  return (
    <div className="space-y-6">
      <IssueImplementationData
        orgId={orgId}
        issueRef={issueRef}
        projection={projection}
      >
        <IssueHandoffData orgId={orgId} issueRef={issueRef} />
        <IssueDeliveryProjectionData
          orgId={orgId}
          issueRef={issueRef}
          request={projection}
        />
      </IssueImplementationData>
    </div>
  )
}

async function IssueActivityData({
  orgId,
  issueRef,
  params,
}: {
  orgId: string
  issueRef: string
  params: ActivityParams
}) {
  const [events, members] = await Promise.all([
    projects.issues.events.list(orgId, issueRef, {
      kind: params.kind,
      actor: params.actor,
      limit: 30,
      startingAfter: params.cursor,
    }),
    loadMemberLabels(orgId),
  ])
  const eventList = events.data?.data ?? []
  const agents = await loadActivityAgentMap(
    orgId,
    eventList.map(issueEventExecutionId)
  )

  return (
    <ActivityHistory
      href={`/issues/${encodeURIComponent(issueRef)}/activity`}
      params={params}
      entries={toActivityEntries(
        eventList.map((event) => fromIssueEvent(event, issueRef)),
        { people: members.labels, agents }
      )}
      nextCursor={events.data?.has_more ? (eventList.at(-1)?.id ?? null) : null}
      people={members.memberOptions}
      error={events.error?.message}
    />
  )
}
