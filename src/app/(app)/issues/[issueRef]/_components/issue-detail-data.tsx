import { IssueTimerTrigger } from '@/features/time/components/issue-timer-trigger'
import Link from 'next/link'
import { IssueArchiveAction } from '@/features/projects/components/issue-archive-action'
import { ExternalTrackingData } from '@/features/projects/components/external-tracking-data'
import { LinkedDocumentsData } from '@/features/delivery/components/linked-documents-data'
import { AiUsageSummary } from '@/features/delivery/components/ai-usage-summary'
import { formatAgentBrief } from '@876/projects/agent-brief'
import { projectsWebOrigin } from '@876/projects/shared/projects-origins'
import { MoreHorizontalIcon } from '@/components/ui/icons'
import { notFound, redirect } from 'next/navigation'
import { Suspense } from 'react'

import { ConsolidatedIssueEvidence } from '@/features/projects/components/consolidated-issue-evidence'
import { AttachmentsData } from '@/features/projects/components/attachments-data'
import { ClientVisibleToggle } from '@/features/collaboration/components/client-visible-toggle'
import { SubscribeButton } from '@/features/collaboration/components/subscribe-button'
import { IssueAcceptanceCriteriaData } from '@/features/projects/components/issue-acceptance-criteria-data'
import { IssueAgentActions } from '@/features/projects/components/issue-agent-actions'
import { IssueDevelopmentLinksData } from '@/features/projects/components/issue-development-links-data'
import { ActivityHistory } from '@/features/activity/activity-history'
import type { ActivityParams } from '@/features/activity/activity-params'
import { fromIssueEvent } from '@/features/activity/activity-sources'
import { RecentActivity } from '@/features/activity/recent-activity'
import { toActivityEntries } from '@/features/activity/to-activity-entry'
import { IssueCommentsLoader } from '@/features/projects/components/issue-comments-loader'
import { IssueLinksData } from '@/features/projects/components/issue-links-data'
import { IssuePlannedSchedulePanel } from '@/features/projects/components/issue-planned-schedule-panel'
import { IssueStatusSelect } from '@/features/projects/components/issue-status-select'
import { RemindersData } from '@/features/projects/components/reminders-data'
import { IssueRemindMeData } from '@/features/projects/components/issue-remind-me-data'
import { IssueTracesToData } from '@/features/projects/traces/issue-traces-to-data'
import { issueEventExecutionId } from '@/features/projects/activity-agent'
import { loadActivityAgentMap } from '@/features/projects/load-activity-agents'
import type { IssueCollection } from '@/features/projects/issues/issue-collection'
import { loadMemberLabels } from '@/features/projects/member-labels'
import { projects } from '@/lib/clients/projects'
import { listViewActor } from '@/lib/views/view-api'
import { getIssueVisibility } from '@/lib/visibility'

import { IssueFavoriteAction } from '@/features/projects/components/issue-favorites-data'
import { IssueHandoffData } from './issue-handoff-data.js'
import { IssueHeader } from './issue-header.js'
import { RecordDetail } from '@/design-system/adaptive/record-detail/record-detail'
import { IssueDeliveryProjectionData } from './issue-delivery-projection-data.js'
import { IssueImplementationData } from './issue-implementation-data.js'
import { IssueMetaRail } from './issue-meta-rail.js'
import { IssueDuplicateNotices } from './issue-duplicate-notices.js'
import { IssueOverview } from './issue-overview.js'
import { IssueVisibilityData } from './issue-visibility-data.js'
import { IssueDetailsRail } from './issue-details-rail.js'
import { IssueWorkPanel } from './issue-work-panel.js'
import { IssueTabs } from './issue-tabs.js'
import type { IssuePageSection } from './issue-route-page.js'
import { Callout } from '@/design-system/data/callout'
import { SheetTrigger } from '@/design-system/overlays/sheet'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@/design-system/overlays/dropdown-menu'
import { Skeleton } from '@/design-system/data/skeleton'
import { Spinner } from '@/components/ui/components/spinner'

export async function IssueDetailData({
  orgId,
  userId,
  canEdit,
  canTrackTime = false,
  canCreateFromSelection = false,
  canToggleVisibility,
  canViewDelivery,
  canViewDocs = false,
  issueRef,
  section,
  activity = { kind: 'all' },
  collection,
}: {
  orgId: string
  userId: string
  canEdit: boolean
  canTrackTime?: boolean
  canCreateFromSelection?: boolean
  canToggleVisibility: boolean
  canViewDelivery: boolean
  canViewDocs?: boolean
  issueRef: string
  section: IssuePageSection
  activity?: ActivityParams
  /** The list the Issue was opened from. */
  collection: IssueCollection | null
}) {
  const decodedIssueRef = decodeURIComponent(issueRef)
  const issuePromise = projects.issues.retrieve(orgId, decodedIssueRef)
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
  const statesPromise = projects.workflowStates.list(orgId, {
    teamId: issue.teamId ?? undefined,
  })
  const canUseDelivery = canViewDelivery && issue.projectId !== null
  if (section === 'delivery' && !canUseDelivery)
    redirect(`/issues/${encodeURIComponent(issue.identifier)}`)

  const subIssuesPromise = projects.issues.list(orgId, {
    parent: issue.id,
    order: 'manual',
    limit: 100,
  })
  const commentsPromise = projects.comments.list(orgId, issue.id, {
    limit: 100,
  })
  // The overview shows the newest changes; comments have their own thread.
  const recentEventsPromise =
    section === 'overview'
      ? projects.issues.events.list(orgId, issue.identifier, {
          kind: 'changes',
          limit: 5,
        })
      : Promise.resolve(null)
  const parentPromise = issue.parentIssueId
    ? projects.issues.retrieve(orgId, issue.parentIssueId)
    : Promise.resolve({ data: null, error: null })
  const visibilityPromise = canToggleVisibility
    ? getIssueVisibility(orgId, decodedIssueRef)
    : Promise.resolve(null)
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
    visible,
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
    visibilityPromise,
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
  const appOrigin = projectsWebOrigin(process.env)
  const agentBrief = formatAgentBrief({
    issue,
    comments: commentsResult.data?.data,
    parentIssue: parentResult.data,
    subIssues: subIssuesResult.data?.data,
    doneStatusKeys: statesResult.data?.data
      .filter((state) => state.category === 'completed')
      .map((state) => state.key),
    appOrigin,
    externalWorkItems: issue.externalWorkItems,
  })

  return (
    <RecordDetail.Root className="w-full" data-issue-view>
      {issue.archivedAt != null ? (
        <Callout tone="negative" role="alert" label="This issue is archived">
          Its status and history are preserved. Restore it to return it to issue
          lists.
        </Callout>
      ) : null}
      {canEdit ? (
        <IssueArchiveAction
          identifier={issue.identifier}
          archived={issue.archivedAt != null}
        />
      ) : null}
      <DropdownMenu>
        <IssueHeader
          issue={issue}
          parentIssue={parentResult.data}
          issuesHref={collection?.back ?? '/issues'}
          canEdit={canEdit}
          revision={issue.revision}
          controls={
            <>
              {collection?.query ? (
                <Suspense fallback={null}>
                  <CollectionLinks
                    orgId={orgId}
                    userId={userId}
                    issueId={issue.id}
                    query={collection.query}
                    hrefFor={collection.hrefFor}
                  />
                </Suspense>
              ) : null}
              {canTrackTime && issue.projectId && issue.archivedAt == null ? (
                <IssueTimerTrigger
                  target={{
                    projectId: issue.projectId,
                    issueId: issue.id,
                    issueIdentifier: issue.identifier,
                  }}
                />
              ) : null}
              <Suspense fallback={null}>
                <IssueFavoriteAction
                  orgId={orgId}
                  userId={userId}
                  issueId={issue.id}
                  archived={issue.archivedAt != null}
                />
              </Suspense>
              <IssueVisibilityData
                issueRef={issue.identifier}
                className="hidden sm:inline-flex"
              />
              <Suspense fallback={null}>
                <IssueRemindMeData
                  orgId={orgId}
                  userId={userId}
                  issueId={issue.id}
                />
              </Suspense>
              <IssueStatusSelect
                issueRef={issue.identifier}
                currentStatus={issue.status}
                variant="compact"
                revision={issue.revision}
                statuses={(statesResult.data?.data ?? []).map((state) => ({
                  key: state.key,
                  label: state.name,
                  category: state.category,
                }))}
                canEdit={canEdit}
                className="w-32"
              />
              <IssueAgentActions
                issueRef={issue.identifier}
                brief={agentBrief}
                issueUrl={`${appOrigin}/issues/${encodeURIComponent(issue.identifier)}`}
                mode="split"
              />
              <DropdownMenuTrigger
                aria-label="More issue actions"
                title="More issue actions"
                className={`border-line bg-raised hover:bg-filled inline-flex size-8 cursor-pointer items-center justify-center rounded-[9px] border ${canToggleVisibility ? '' : 'sm:hidden'}`}
              >
                <MoreHorizontalIcon aria-hidden="true" className="size-4" />
              </DropdownMenuTrigger>
              <SheetTrigger className="focus-visible:outline-info text-fg-muted hover:text-fg ml-auto min-h-8 cursor-pointer px-1 text-xs hover:underline focus-visible:outline-2 min-[901px]:hidden">
                Details ›
              </SheetTrigger>
            </>
          }
        />
        <DropdownMenuContent align="end" className="w-64">
          <SubscribeButton
            subjectType="work-item"
            subjectId={issue.identifier}
            menuItem
            className="sm:hidden"
          />
          {canToggleVisibility && visible !== null ? (
            <ClientVisibleToggle
              endpoint={`/api/issues/${encodeURIComponent(issue.identifier)}/visibility`}
              initialVisible={visible}
              label={issue.title}
              menuItem
            />
          ) : null}
          <IssueAgentActions
            issueRef={issue.identifier}
            brief={agentBrief}
            issueUrl={`${appOrigin}/issues/${encodeURIComponent(issue.identifier)}`}
            mode="menu-items"
            menuItemsClassName="sm:hidden"
          />
        </DropdownMenuContent>
      </DropdownMenu>
      <IssueTabs issueRef={issue.identifier} canViewDelivery={canUseDelivery} />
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
                href={`/issues/${encodeURIComponent(issue.identifier)}/activity`}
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
              <AiUsageSummary
                orgId={orgId}
                scope={{ issueId: issue.id }}
                variant="panel"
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
    </RecordDetail.Root>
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

/** The Issues before and after this one in the list it was opened from. */
async function CollectionLinks({
  orgId,
  userId,
  issueId,
  query,
  hrefFor,
}: {
  orgId: string
  userId: string
  issueId: string
  query: NonNullable<IssueCollection['query']>
  hrefFor: IssueCollection['hrefFor']
}) {
  // Without an answer the page only misses its next and previous links.
  const result = await listViewActor(orgId, userId)
    .then((actor) =>
      projects.issues.neighbours(orgId, issueId, { ...query, ...actor })
    )
    .catch(() => null)
  if (!result?.data) return null
  const { previous, next } = result.data
  return (
    <>
      {previous ? (
        <Link
          className="text-small underline"
          href={hrefFor(previous.identifier)}
        >
          Previous issue
        </Link>
      ) : null}
      {next ? (
        <Link className="text-small underline" href={hrefFor(next.identifier)}>
          Next issue
        </Link>
      ) : null}
    </>
  )
}
