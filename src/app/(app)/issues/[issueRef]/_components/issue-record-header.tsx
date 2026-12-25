import { Suspense } from 'react'
import type { AccessContext } from '@876/projects/shared/core/access/index'
import { notFound } from 'next/navigation'
import { formatAgentBrief } from '@876/projects/agent-brief'
import { projectsWebOrigin } from '@876/projects/shared/projects-origins'

import { MoreHorizontalIcon } from '@/components/ui/icons'
import {
  CompactOnly,
  RegularOnly,
} from '@/design-system/adaptive/environment/size-class-gate'
import { Callout } from '@/design-system/data/callout'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@/design-system/overlays/dropdown-menu'
import { SheetTrigger } from '@/design-system/overlays/sheet'
import { ClientVisibleToggle } from '@/features/collaboration/components/client-visible-toggle'
import { SubscribeButton } from '@/features/collaboration/components/subscribe-button'
import { IssueAgentActions } from '@/features/projects/components/issue-agent-actions'
import { IssueArchiveAction } from '@/features/projects/components/issue-archive-action'
import { IssueFavoriteAction } from '@/features/projects/components/issue-favorites-data'
import { IssueRemindMeData } from '@/features/projects/components/issue-remind-me-data'
import { IssueStatusSelect } from '@/features/projects/components/issue-status-select'
import { RecordStepper } from '@/features/records/record-stepper'
import { IssueTimerTrigger } from '@/features/time/components/issue-timer-trigger'
import { canAccess, canAccessModule } from '@/lib/auth/access-context'
import {
  loadIssue,
  loadIssueComments,
  loadSubIssues,
  loadWorkflowStates,
} from '@/lib/records/loaders'
import { getIssueVisibility } from '@/lib/visibility'

import { IssueHeader } from './issue-header.js'
import { IssueTabs } from './issue-tabs.js'
import { IssueVisibilityData } from './issue-visibility-data.js'

/**
 * The Issue's header and tabs, drawn by its layout so they stay put while the
 * tabs change. A read that fails is said by the page under it.
 */
export async function IssueRecordHeader({
  orgId,
  userId,
  issueRef,
  access,
}: {
  orgId: string
  userId: string
  issueRef: string
  access: AccessContext
}) {
  const issueResult = await loadIssue(orgId, decodeURIComponent(issueRef))
  if (issueResult.error?.code === 'projects/issue-not-found') notFound()
  if (issueResult.error || !issueResult.data) return null

  const issue = issueResult.data
  const canEdit = canAccess(access, 'issues.edit')
  const canTrackTime =
    canAccessModule(access, 'time-tracking') &&
    canAccess(access, 'projects.view') &&
    canAccess(access, 'projects.edit')
  const canToggleVisibility = canAccess(access, 'projects.edit')
  const canViewDelivery = canAccess(access, 'delivery.view')
  const canUseDelivery = canViewDelivery && issue.projectId !== null

  const [parentResult, statesResult, visible, commentsResult, subIssuesResult] =
    await Promise.all([
      issue.parentIssueId
        ? loadIssue(orgId, issue.parentIssueId)
        : Promise.resolve({ data: null, error: null }),
      loadWorkflowStates(orgId, issue.teamId ?? undefined),
      canToggleVisibility
        ? getIssueVisibility(orgId, decodeURIComponent(issueRef))
        : Promise.resolve(null),
      loadIssueComments(orgId, issue.id),
      loadSubIssues(orgId, issue.id),
    ])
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

  const archiveAction = canEdit ? (
    <IssueArchiveAction
      identifier={issue.identifier}
      archived={issue.archivedAt != null}
    />
  ) : null

  return (
    <>
      <RecordStepper
        resource="projects.issues"
        recordId={issue.id}
        basePath="/issues"
        listLabel="Issues"
        noun="issue"
      />
      {issue.archivedAt != null ? (
        <Callout tone="negative" role="alert" label="This issue is archived">
          Its status and history are preserved. Restore it to return it to issue
          lists.
        </Callout>
      ) : null}
      {/* A phone starts with the hero; the button follows it there. */}
      {archiveAction ? <RegularOnly>{archiveAction}</RegularOnly> : null}
      <DropdownMenu>
        <IssueHeader
          issue={issue}
          parentIssue={parentResult.data}
          canEdit={canEdit}
          canComment={canAccess(access, 'comments.create')}
          revision={issue.revision}
          controls={
            <>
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
        {archiveAction ? <CompactOnly>{archiveAction}</CompactOnly> : null}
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
    </>
  )
}
