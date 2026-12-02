import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Suspense } from 'react'
import { isIssueActiveWork } from '@876/projects/issue-state'

import { SubscribeButton } from '@/features/collaboration/components/subscribe-button'
import { AttachmentsData } from '@/features/projects/components/attachments-data'
import { ProjectCustomFieldsPanel } from '@/features/projects/components/project-custom-fields-panel'
import { WorkBreakdownData } from '@/features/projects/components/work-breakdown-data'
import { loadActivityAgentMap } from '@/features/projects/load-activity-agents'
import { loadMemberLabels } from '@/features/projects/member-labels'
import { ProjectOverview } from '@/features/projects/overview/project-overview'
import { projects } from '@/lib/clients/projects'

import { ProjectInitiativeChips } from '@/features/initiatives/project-initiative-chips'
import { ProjectTabsData } from './project-tabs.js'
import { ProjectActionsMenu } from '@/features/projects/components/project-actions-menu'
import { Callout } from '@/design-system/data/callout'
import { Card, CardContent } from '@/design-system/data/card'

export async function ProjectDetailData({
  orgId,
  userId,
  projectId,
  canEdit,
  roleKeys,
}: {
  orgId: string
  userId: string
  projectId: string
  canEdit: boolean
  roleKeys: readonly string[]
}) {
  const [
    overviewResult,
    historyResult,
    updatesResult,
    draftsResult,
    pinsResult,
    issuesResult,
    claimsResult,
    membersResult,
    projectFieldsResult,
  ] = await Promise.all([
    projects.projects.overview(orgId, projectId),
    projects.projects.progress.history(orgId, projectId, { days: 30 }),
    projects.statusUpdates.list(orgId, projectId, { limit: 10 }),
    // Drafts need projects.edit; skip the call for readers.
    canEdit
      ? projects.statusUpdates.list(orgId, projectId, { drafts: true })
      : Promise.resolve(null),
    projects.resourcePins.list(orgId, projectId),
    projects.issues.list(orgId, { project: projectId, limit: 100 }),
    // A failed claims read only drops the live-session signal.
    projects.agentSessions.claims(orgId, { projectId, limit: 200 }),
    loadMemberLabels(orgId),
    projects.projectCustomFields.list(orgId),
  ])

  if (overviewResult.error?.code === 'projects/project-not-found') notFound()
  if (overviewResult.error || !overviewResult.data)
    return (
      <Callout
        tone="negative"
        role="alert"
        label="The project could not be loaded"
      >
        {overviewResult.error?.message ?? 'The project could not be loaded.'}
      </Callout>
    )

  const overview = overviewResult.data
  const project = overview.project
  const agentActors = await loadActivityAgentMap(
    orgId,
    overview.recentActivity
      .filter(
        (event) =>
          event.actorType === 'agent' || event.actorType === 'execution'
      )
      .map((event) => event.actorId)
  )
  const enrichmentError =
    updatesResult.error ??
    pinsResult.error ??
    issuesResult.error ??
    membersResult.error ??
    draftsResult?.error ??
    historyResult.error

  // Server Components evaluate once per request, so capturing request time
  // here is stable; the render-purity rule targets client re-renders.
  // eslint-disable-next-line react-hooks/purity -- request-time capture in Server Component
  const now = Math.floor(Date.now() / 1000)
  const claimedIssueIds = new Set(
    (claimsResult.data?.claims ?? []).map((claim) => claim.issueId)
  )
  const activeIssues = (issuesResult.data?.data ?? [])
    .filter((issue) => isIssueActiveWork(issue, claimedIssueIds.has(issue.id)))
    .slice(0, 8)
    .map((issue) => ({
      id: issue.id,
      identifier: issue.identifier,
      title: issue.title,
    }))

  return (
    <div className="flex min-w-0 flex-col gap-4">
      {enrichmentError ? (
        <Callout
          tone="negative"
          role="alert"
          label="Some project details could not be loaded"
        >
          {enrichmentError.message}
        </Callout>
      ) : null}

      <nav aria-label="Breadcrumb" className="projects-breadcrumb">
        <Link href="/projects">Projects</Link>
      </nav>

      <ProjectTabsData
        projectId={projectId}
        orgId={orgId}
        roleKeys={roleKeys}
      />

      <ProjectInitiativeChips orgId={orgId} projectId={projectId} />

      <ProjectOverview
        project={project}
        canEdit={canEdit}
        memberLabels={membersResult.labels}
        teams={overview.teams}
        members={overview.members}
        labels={overview.labels}
        updates={updatesResult.data?.data ?? []}
        drafts={draftsResult?.data?.data ?? []}
        pins={pinsResult.data?.data ?? []}
        progress={overview.progress}
        history={historyResult.data ?? null}
        recentActivity={overview.recentActivity}
        agentActors={agentActors}
        activeIssues={activeIssues}
        now={now}
        blockedIssues={overview.totals.blockedIssues}
        actions={
          <>
            <SubscribeButton subjectType="project" subjectId={project.id} />
            {canEdit ? <ProjectActionsMenu project={project} /> : null}
          </>
        }
      />

      <ProjectCustomFieldsPanel
        fields={projectFieldsResult.data?.data ?? []}
        values={project.customFields ?? []}
      />
      <Suspense fallback={<SectionSkeleton />}>
        <WorkBreakdownData orgId={orgId} projectId={projectId} />
      </Suspense>
      <Suspense fallback={<SectionSkeleton />}>
        <AttachmentsData
          orgId={orgId}
          userId={userId}
          projectId={project.id}
          resourceType="project"
          resourceId={project.id}
          canEdit={canEdit}
        />
      </Suspense>
    </div>
  )
}

function SectionSkeleton() {
  return (
    <Card>
      <CardContent>
        <div
          aria-hidden="true"
          className="bg-fg/[0.06] h-48 animate-pulse rounded-lg motion-reduce:animate-none"
        />
      </CardContent>
    </Card>
  )
}
