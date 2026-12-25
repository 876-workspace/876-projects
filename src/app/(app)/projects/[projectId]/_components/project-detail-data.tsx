import Link from 'next/link'
import { Pencil } from '@/components/ui/icons'
import { notFound } from 'next/navigation'
import { Suspense } from 'react'
import { isIssueActiveWork } from '@876/projects/issue-state'

import { SubscribeButton } from '@/features/collaboration/components/subscribe-button'
import { AttachmentsData } from '@/features/projects/components/attachments-data'
import { ProjectCustomFieldsPanel } from '@/features/projects/components/project-custom-fields-panel'
import { loadActivityAgentMap } from '@/features/projects/load-activity-agents'
import { loadMemberLabels } from '@/features/projects/member-labels'
import { loadNextIssues } from '@/features/projects/load-next-issues'
import { InsightTileData } from '@/features/layouts/insight-tile-data'
import { loadLayout } from '@/features/layouts/load-layout'
import { slotKey } from '@/features/layouts/slot-key'
import { TileBoundary } from '@/features/layouts/tile-boundary'
import { insightDefinition } from '@/features/insights/catalog'
import { FailureNotice } from '@/design-system/data/failure-notice'
import { ProjectOverview } from '@/features/projects/overview/project-overview'
import { projects } from '@/lib/clients/projects'
import type { MetricRequest } from '@876/projects/metrics'
import type { ProjectMetrics } from '@/features/projects/overview/headline-grid'

import { ProjectInitiativeChips } from '@/features/initiatives/project-initiative-chips'
import { ProjectTabsData } from './project-tabs.js'
import { ProjectAppearance } from '@/features/projects/components/project-appearance'
import { projectRecordActions } from '../_lib/project-actions'
import { Callout } from '@/design-system/data/callout'
import { Card, CardContent } from '@/design-system/data/card'

const HEADLINE_METRICS = [
  { key: 'issues-open' },
  { key: 'issues-in-progress' },
  { key: 'issues-blocked' },
  { key: 'issues-overdue' },
  { key: 'issues-unassigned' },
  {
    key: 'issues-completed',
    window: { kind: 'period', period: 'last-30-days' },
    compare: 'previous-period',
  },
  {
    key: 'executions-running',
  },
  {
    key: 'executions-failed',
    window: { kind: 'period', period: 'last-30-days' },
  },
] as const satisfies MetricRequest[]

/** One metric batch for the Project. A failed batch is returned, never thrown. */
async function loadProjectMetrics(
  orgId: string,
  projectId: string
): Promise<ProjectMetrics> {
  try {
    const result = await projects.metrics.query(orgId, {
      scope: { type: 'project', id: projectId },
      metrics: [...HEADLINE_METRICS],
    })
    if (result.error || !result.data)
      return {
        status: 'error',
        message: result.error?.message ?? 'The numbers could not be loaded.',
      }
    return { status: 'ok', results: result.data.data }
  } catch (error) {
    return {
      status: 'error',
      message:
        error instanceof Error
          ? error.message
          : 'The numbers could not be loaded.',
    }
  }
}

export async function ProjectDetailData({
  orgId,
  userId,
  projectId,
  canEdit,
  roleKeys,
  customizing = false,
}: {
  orgId: string
  userId: string
  projectId: string
  canEdit: boolean
  roleKeys: readonly string[]
  /** The viewer is editing the page's layout. */
  customizing?: boolean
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
    metricsResult,
    nextIssues,
    { layout, error: layoutError },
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
    loadProjectMetrics(orgId, projectId),
    loadNextIssues(orgId, { scope: 'project', id: projectId }),
    loadLayout({
      orgId,
      userId,
      surface: 'project-overview',
      permissions: roleKeys,
      // Only the fallback reads this; the service resolves the real modules.
      modules: ['projects', 'issues', 'delivery'],
    }),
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
      assignee: issue.assigneeUserId
        ? (membersResult.labels[issue.assigneeUserId] ?? 'Unknown member')
        : claimedIssueIds.has(issue.id)
          ? 'Agent'
          : null,
    }))

  const editing = customizing && !layoutError
  const projectHref = `/projects/${encodeURIComponent(project.id)}`
  const insightSlots = Object.fromEntries(
    layout.tiles.flatMap((tile) => {
      const definition = insightDefinition(tile.insightKey)
      if (!definition) return []
      const key = slotKey(tile)
      return [
        [
          key,
          <TileBoundary key={key} name={definition.name}>
            <InsightTileData
              orgId={orgId}
              userId={userId}
              tile={{ ...tile, scope: { type: 'project', id: project.id } }}
              options={{ project: [], goal: [], team: [] }}
              caption="This project"
            />
          </TileBoundary>,
        ],
      ]
    })
  )

  return (
    <div className="flex min-w-0 flex-col gap-4">
      {layoutError ? (
        <FailureNotice
          label="Your layout could not be loaded"
          error={{ message: layoutError }}
        />
      ) : null}
      {enrichmentError ? (
        <Callout
          tone="negative"
          role="alert"
          label="Some project details could not be loaded"
        >
          {enrichmentError.message}
        </Callout>
      ) : null}

      <nav
        aria-label="Breadcrumb"
        className="text-fg-muted text-small hidden items-center gap-1.5 md:flex"
      >
        <Link href="/projects" className="hover:text-fg">
          Projects
        </Link>
      </nav>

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
        metrics={metricsResult}
        nextIssues={nextIssues}
        tabs={
          <ProjectTabsData
            projectId={projectId}
            orgId={orgId}
            roleKeys={roleKeys}
          />
        }
        initiatives={
          <ProjectInitiativeChips orgId={orgId} projectId={projectId} />
        }
        layout={{
          tiles: layout.tiles,
          editor: editing
            ? {
                available: layout.available,
                canSetOrganizationDefault: layout.canSetOrganizationDefault,
                // Insights here always read this project.
                scopes: { project: [], goal: [], team: [] },
                widgetModules: [],
              }
            : undefined,
        }}
        insightSlots={insightSlots}
        actions={[
          ...projectRecordActions({ id: project.id, canEdit }),
          ...(layoutError || editing
            ? []
            : [
                {
                  id: 'project.customize',
                  kind: 'link' as const,
                  href: `${projectHref}?customize=1`,
                  label: 'Customize',
                  icon: <Pencil aria-hidden />,
                  placement: 'overflow' as const,
                },
              ]),
        ]}
        controls={
          <>
            <SubscribeButton subjectType="project" subjectId={project.id} />
            {canEdit ? <ProjectAppearance project={project} /> : null}
          </>
        }
      />

      <ProjectCustomFieldsPanel
        fields={projectFieldsResult.data?.data ?? []}
        values={project.customFields ?? []}
      />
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
