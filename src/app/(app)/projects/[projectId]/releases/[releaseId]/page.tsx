import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { Suspense } from 'react'

import {
  ReleaseDetailView,
  type ReleaseActivityItem,
  type ReleaseDevelopmentLinkSummary,
  type ReleaseIssueSummary,
} from '@/features/projects/releases/release-detail-view'
import { canAccess } from '@/lib/auth/access-context'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { projectMetadata } from '@/lib/metadata/record-titles'

import { ProjectBreadcrumb } from '../../_components/project-breadcrumb.js'
import { ProjectTabs } from '../../_components/project-tabs.js'
import { Callout } from '@/design-system/data/callout'
import { Page, PageBack, PageTitle } from '@/design-system/layout/page'
import { Skeleton } from '@/design-system/data/skeleton'

export async function generateMetadata({
  params,
}: {
  params: Promise<{ projectId: string; releaseId: string }>
}): Promise<Metadata> {
  return projectMetadata(params, 'Release')
}

async function ReleaseDetailData({
  orgId,
  projectId,
  releaseId,
  canPromoteDeployments,
  canPublishReleases,
  canEditIssues,
  canManageRelease,
}: {
  orgId: string
  projectId: string
  releaseId: string
  canPromoteDeployments: boolean
  canPublishReleases: boolean
  canEditIssues: boolean
  canManageRelease: boolean
}) {
  const [pageResult, activityResult] = await Promise.all([
    projects.releases.page(orgId, projectId, releaseId),
    projects.activity.listProjectActivity(orgId, projectId, { limit: 100 }),
  ])
  if (
    pageResult.error?.code === 'projects/project-not-found' ||
    pageResult.error?.code === 'projects/release-not-found'
  )
    notFound()
  if (pageResult.error || !pageResult.data)
    return (
      <Callout tone="negative" role="alert" label="Release could not be loaded">
        {pageResult.error?.message ?? 'Unknown error'}
      </Callout>
    )

  const release = pageResult.data.release
  const [unitResult, unitReleasesResult] = await Promise.all([
    projects.releaseUnits.retrieve(orgId, projectId, release.releaseUnitId),
    projects.releases.list(orgId, projectId, {
      unit: release.releaseUnitId,
      status: 'released',
      limit: 20,
    }),
  ])

  const unit = unitResult.data ?? null
  let unitName: string | undefined
  if (unit) {
    const entityResult = await projects.software.retrieve(
      orgId,
      projectId,
      unit.softwareEntityId
    )
    if (entityResult.data?.name) unitName = entityResult.data.name
  }

  const rollbackCandidate = (unitReleasesResult.data?.data ?? []).find(
    (candidate) =>
      candidate.id !== release.id && candidate.status === 'released'
  )

  const filteredActivity: ReleaseActivityItem[] = (
    activityResult.data?.items ?? []
  )
    .filter(
      (item) =>
        item.type.startsWith('release.') &&
        (item.subjectId === release.id ||
          item.toValue === release.version ||
          item.fromValue === release.version)
    )
    .map((item) => ({
      id: item.id,
      eventType: item.type,
      summary: item.toValue
        ? `${item.type.replace(/^release\./, '').replace(/_/g, ' ')}: ${item.fromValue ? `${item.fromValue} → ` : ''}${item.toValue}`
        : item.type.replace(/^release\./, '').replace(/_/g, ' '),
      actorName: item.actor?.label ?? null,
      createdAt: item.createdAt,
    }))

  return (
    <ReleaseDetailView
      projectId={projectId}
      release={release}
      unit={unit}
      unitName={unitName}
      changeEntries={pageResult.data.changeEntries ?? []}
      deploymentRecords={pageResult.data.deploymentRecords ?? []}
      issues={
        (pageResult.data.issues ?? []) as unknown as ReleaseIssueSummary[]
      }
      regressions={
        (pageResult.data.regressions ?? []) as unknown as ReleaseIssueSummary[]
      }
      pullRequests={
        (pageResult.data.pullRequests ??
          []) as unknown as ReleaseDevelopmentLinkSummary[]
      }
      deployments={
        (pageResult.data.deployments ??
          []) as unknown as ReleaseDevelopmentLinkSummary[]
      }
      activity={filteredActivity}
      rollbackTargetVersion={rollbackCandidate?.version ?? null}
      canPromoteDeployments={canPromoteDeployments}
      canPublishReleases={canPublishReleases}
      canEditIssues={canEditIssues}
      canManageRelease={canManageRelease}
    />
  )
}

export default async function ProjectReleaseDetailPage({
  params,
}: {
  params: Promise<{ projectId: string; releaseId: string }>
}) {
  const access = await requireAppAccess({
    module: 'projects',
    permission: 'projects.view',
  })
  const { orgId } = await requireProjectsContext()
  const { projectId, releaseId } = await params

  return (
    <Page>
      <PageBack
        href={`/projects/${encodeURIComponent(projectId)}/releases`}
        label="Releases"
      />
      <ProjectBreadcrumb projectId={projectId} />
      <ProjectTabs projectId={projectId} />
      <PageTitle>Release</PageTitle>
      <Suspense fallback={<Skeleton className="h-64" />}>
        <ReleaseDetailData
          orgId={orgId}
          projectId={projectId}
          releaseId={releaseId}
          canPromoteDeployments={canAccess(access, 'deployments.promote')}
          canPublishReleases={canAccess(access, 'releases.publish')}
          canEditIssues={canAccess(access, 'issues.edit')}
          canManageRelease={canAccess(access, 'releases.manage')}
        />
      </Suspense>
    </Page>
  )
}
