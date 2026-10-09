import { ExternalTrackingData } from '@/features/projects/components/external-tracking-data'
import { LinkedDocumentsData } from '@/features/delivery/components/linked-documents-data'
import {
  IssueActivityPanel,
  IssueDetailBody,
  IssueDetailHeader,
  IssueMetaRail,
} from '@876/projects-ui/issue-detail'
import { IssueAgentActions } from '@876/projects-ui/issue-agent-actions'
import { formatAgentBrief } from '@876/projects/agent-brief'
import { AppError } from '@876/ui/app-error'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@876/ui/dropdown-menu'
import { MoreHorizontalIcon } from '@876/ui/icons'
import { notFound, redirect } from 'next/navigation'
import { Suspense } from 'react'
import { SheetTrigger } from '@876/ui/sheet'

import { AttachmentsData } from '@/features/projects/components/attachments-data'
import { ClientVisibleToggle } from '@/features/collaboration/components/client-visible-toggle'
import { FollowButton } from '@/features/collaboration/components/follow-button'
import { IssueAcceptanceCriteriaData } from '@/features/projects/components/issue-acceptance-criteria-data'
import { IssueDevelopmentLinksData } from '@/features/projects/components/issue-development-links-data'
import { IssueCommentsLoader } from '@/features/projects/components/issue-comments-loader'
import { IssueLinksData } from '@/features/projects/components/issue-links-data'
import { IssuePlannedSchedulePanel } from '@/features/projects/components/issue-planned-schedule-panel'
import { IssueStatusSelect } from '@/features/projects/components/issue-status-select'
import { RemindersData } from '@/features/projects/components/reminders-data'
import { loadMemberLabels } from '@/features/projects/member-labels'
import { projects } from '@/lib/clients/projects'
import { getIssueVisibility } from '@/lib/visibility'

import { IssueImplementationData } from './issue-implementation-data'
import { IssueVisibilityData } from './issue-visibility-data'
import { IssueDetailsRail } from './issue-details-rail'
import { IssueWorkPanel } from './issue-work-panel'
import { IssueTabs } from './issue-tabs'
import type { IssuePageSection } from './issue-route-page'

export async function IssueDetailData({
  orgId,
  userId,
  canEdit,
  canToggleVisibility,
  canViewDelivery,
  canViewDocs = false,
  issueRef,
  section,
}: {
  orgId: string
  userId: string
  canEdit: boolean
  canToggleVisibility: boolean
  canViewDelivery: boolean
  canViewDocs?: boolean
  issueRef: string
  section: IssuePageSection
}) {
  const decodedIssueRef = decodeURIComponent(issueRef)
  const issuePromise = projects.issues.retrieve(orgId, decodedIssueRef)
  const followPromise = projects.followers.list(orgId, {
    subjectType: 'work-item',
    subjectId: decodedIssueRef,
    limit: 100,
  })
  const fieldsPromise = projects.customFields.list(orgId)
  const membersPromise = loadMemberLabels(orgId)
  const statesPromise = projects.workflowStates.list(orgId)
  const issueResult = await issuePromise
  if (issueResult.error?.code === 'projects/issue-not-found') notFound()
  if (issueResult.error || !issueResult.data)
    return (
      <AppError
        title="The issue could not be loaded"
        error={
          issueResult.error ?? {
            code: 'projects/issue-unavailable',
            message: 'The issue could not be loaded.',
          }
        }
        variant="banner"
      />
    )

  const issue = issueResult.data
  if (section === 'delivery' && !canViewDelivery)
    redirect(`/issues/${encodeURIComponent(issue.identifier)}`)

  const subIssuesPromise = projects.issues.list(orgId, {
    parent: issue.id,
    limit: 100,
  })
  const commentsPromise = projects.comments.list(orgId, issue.id, {
    limit: 100,
  })
  const parentPromise = issue.parentIssueId
    ? projects.issues.retrieve(orgId, issue.parentIssueId)
    : Promise.resolve({ data: null, error: null })
  const visibilityPromise = canToggleVisibility
    ? getIssueVisibility(orgId, decodedIssueRef)
    : Promise.resolve(null)
  const [
    fieldsResult,
    membersResult,
    subIssuesResult,
    parentResult,
    statesResult,
    followResult,
    visible,
    commentsResult,
  ] = await Promise.all([
    fieldsPromise,
    membersPromise,
    subIssuesPromise,
    parentPromise,
    statesPromise,
    followPromise,
    visibilityPromise,
    commentsPromise,
  ])
  const following = followResult.data
    ? followResult.data.data.some((follower) => follower.userId === userId)
    : false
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
    projectHref: `/projects/${issue.projectId}`,
  }
  const editHref = `/issues/${issue.identifier}/edit`
  const appOrigin =
    process.env.NEXT_PUBLIC_PROJECTS_URL?.trim() ||
    'https://876-projects.vercel.app'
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
    <div className="mx-auto w-full max-w-[1280px]" data-issue-view>
      <DropdownMenu>
        <IssueDetailHeader
          issue={issue}
          parentIssue={parentResult.data}
          issuesHref="/issues"
          projectHref={`/projects/${issue.projectId}`}
          editHref={editHref}
          mobileOverflow={
            <DropdownMenuTrigger
              aria-label="More issue actions"
              title="More issue actions"
              className="border-border-strong hover:bg-muted inline-flex size-10 items-center justify-center rounded-md border sm:hidden"
            >
              <MoreHorizontalIcon aria-hidden="true" className="size-5" />
            </DropdownMenuTrigger>
          }
          detailsTrigger={
            <SheetTrigger className="text-info focus-visible:outline-primary min-h-8 px-1 text-[0.8125rem] hover:underline focus-visible:outline-2">
              Details ›
            </SheetTrigger>
          }
          actions={
            <>
              <IssueVisibilityData
                issueRef={issue.identifier}
                following={following}
                className="hidden sm:inline-flex"
              />
              <IssueStatusSelect
                issueRef={issue.identifier}
                currentStatus={issue.status}
                variant="compact"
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
              {canToggleVisibility ? (
                <DropdownMenuTrigger
                  aria-label="More issue actions"
                  title="More issue actions"
                  className="border-border-strong hover:bg-muted hidden size-8 items-center justify-center rounded-md border sm:inline-flex"
                >
                  <MoreHorizontalIcon aria-hidden="true" className="size-4" />
                </DropdownMenuTrigger>
              ) : null}
            </>
          }
          mobileActions={
            <>
              <IssueStatusSelect
                issueRef={issue.identifier}
                currentStatus={issue.status}
                variant="compact"
                statuses={(statesResult.data?.data ?? []).map((state) => ({
                  key: state.key,
                  label: state.name,
                  category: state.category,
                }))}
                canEdit={canEdit}
                className="min-w-0 flex-1"
              />
              <IssueAgentActions
                issueRef={issue.identifier}
                brief={agentBrief}
                issueUrl={`${appOrigin}/issues/${encodeURIComponent(issue.identifier)}`}
                mode="icon"
              />
            </>
          }
        />
        <DropdownMenuContent align="end" className="w-64">
          <FollowButton
            subjectType="work-item"
            subjectId={issue.identifier}
            initialFollowing={following}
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
      <IssueTabs
        issueRef={issue.identifier}
        commentCount={issue.commentCount}
        canViewDelivery={canViewDelivery}
      />
      {enrichmentError ? (
        <div className="px-[var(--876-shell-gutter)] pt-3">
          <AppError
            title="Some issue details could not be loaded"
            error={enrichmentError}
            variant="banner"
          />
        </div>
      ) : null}
      <div
        className={`mt-4 min-w-0 px-[var(--876-shell-gutter)] ${section === 'overview' ? 'grid grid-cols-1 items-start gap-4 min-[901px]:grid-cols-[minmax(0,1fr)_280px] min-[901px]:gap-6 min-[1101px]:grid-cols-[minmax(0,1fr)_320px] min-[1280px]:grid-cols-[minmax(0,1fr)_360px]' : 'block'}`}
      >
        <main className="min-w-0 space-y-3 outline-none sm:space-y-4">
          {section === 'overview' ? (
            <>
              <IssueDetailBody
                {...detailProps}
                editHref={editHref}
                acceptanceCriteria={
                  <Suspense
                    fallback={<div className="876-card h-36 animate-pulse" />}
                  >
                    <IssueAcceptanceCriteriaData
                      orgId={orgId}
                      issueId={issue.id}
                      userLabels={membersResult.labels}
                    />
                  </Suspense>
                }
              />
              {canViewDocs ? (
                <Suspense
                  fallback={
                    <p role="status" className="text-muted-foreground text-sm">
                      Loading documents…
                    </p>
                  }
                >
                  <LinkedDocumentsData
                    orgId={orgId}
                    projectId={issue.projectId}
                    issueId={issue.id}
                  />
                </Suspense>
              ) : null}
            </>
          ) : null}
          {section === 'delivery' && canViewDelivery ? (
            <Suspense
              fallback={<div className="876-card h-52 animate-pulse" />}
            >
              <IssueImplementationData
                orgId={orgId}
                issueRef={issue.identifier}
              />
            </Suspense>
          ) : null}
          {section === 'discussion' ? (
            <Suspense
              fallback={<div className="876-card h-52 animate-pulse" />}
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
              fallback={<div className="876-card h-48 animate-pulse" />}
            >
              <IssueActivityData orgId={orgId} issueRef={issue.identifier} />
            </Suspense>
          ) : null}
          {section === 'files' ? (
            <Suspense
              fallback={<div className="876-card h-48 animate-pulse" />}
            >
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
              externalTracking={
                <Suspense
                  fallback={
                    <span className="text-muted-foreground text-xs">
                      Loading…
                    </span>
                  }
                >
                  <ExternalTrackingData
                    orgId={orgId}
                    issueRef={issue.identifier}
                    projectId={issue.projectId}
                    title={issue.title}
                    canEdit={canEdit}
                    internalTypeKey={issue.typeKey}
                  />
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
          <Suspense fallback={<div className="876-card h-44 animate-pulse" />}>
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
          />
          <Suspense
            fallback={
              <div className="h-10 animate-pulse border-t border-[var(--876-surface-border)]" />
            }
          >
            <IssueDevelopmentLinksData
              orgId={orgId}
              issueRef={issue.identifier}
            />
          </Suspense>
          <Suspense
            fallback={
              <div className="text-muted-foreground text-sm">
                Loading reminders…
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

async function IssueActivityData({
  orgId,
  issueRef,
}: {
  orgId: string
  issueRef: string
}) {
  const [events, members] = await Promise.all([
    projects.issues.events.list(orgId, issueRef),
    loadMemberLabels(orgId),
  ])
  if (events.error)
    return (
      <AppError
        title="Activity could not be loaded"
        error={events.error}
        variant="banner"
      />
    )

  return (
    <IssueActivityPanel
      events={events.data?.data ?? []}
      userLabels={members.labels}
    />
  )
}
