import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { Suspense } from 'react'

import { ReleasesView } from '@/features/projects/releases/releases-view'
import { canAccess } from '@/lib/auth/access-context'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { projectMetadata } from '@/lib/metadata/record-titles'

import { ProjectBreadcrumb } from '../_components/project-breadcrumb.js'
import { ProjectTabs } from '../_components/project-tabs.js'
import { Callout } from '@/design-system/data/callout'
import { Page, PageTitle } from '@/design-system/layout/page'
import { Skeleton } from '@/design-system/data/skeleton'

export async function generateMetadata({
  params,
}: {
  params: Promise<{ projectId: string }>
}): Promise<Metadata> {
  return projectMetadata(params, 'Releases')
}

async function ReleasesTabData({
  orgId,
  projectId,
  requestedUnitId,
  canManageReleases,
}: {
  orgId: string
  projectId: string
  requestedUnitId?: string
  canManageReleases: boolean
}) {
  const [projectResult, unitsResult, releasesResult, softwareResult] =
    await Promise.all([
      projects.projects.retrieve(orgId, projectId),
      projects.releaseUnits.list(orgId, projectId),
      projects.releases.list(orgId, projectId, { limit: 100 }),
      projects.software.list(orgId, projectId, { limit: 100 }),
    ])
  if (projectResult.error?.code === 'projects/project-not-found') notFound()
  if (releasesResult.error)
    return (
      <Callout
        tone="negative"
        role="alert"
        label="Releases could not be loaded"
      >
        {releasesResult.error.message}
      </Callout>
    )
  if (unitsResult.error)
    return (
      <Callout
        tone="negative"
        role="alert"
        label="Release units could not be loaded"
      >
        {unitsResult.error.message}
      </Callout>
    )

  const units = unitsResult.data?.items ?? []
  const selectedUnit =
    (requestedUnitId
      ? units.find((u) => u.id === requestedUnitId)
      : undefined) ??
    units[0] ??
    null

  const unitNamesBySoftwareEntityId: Record<string, string> = {}
  for (const entity of softwareResult.data?.data ?? []) {
    unitNamesBySoftwareEntityId[entity.id] = entity.name
  }

  let unitStatus = null
  const changeCountsByReleaseId: Record<string, number> = {}
  if (selectedUnit) {
    const [statusResult, entriesResult] = await Promise.all([
      projects.releaseUnits.status(orgId, projectId, selectedUnit.id),
      projects.changeEntries.list(orgId, projectId, selectedUnit.id),
    ])
    unitStatus = statusResult.data ?? null
    for (const entry of entriesResult.data ?? []) {
      if (entry.releaseId) {
        changeCountsByReleaseId[entry.releaseId] =
          (changeCountsByReleaseId[entry.releaseId] ?? 0) + 1
      }
    }
  }

  return (
    <ReleasesView
      projectId={projectId}
      units={units}
      selectedUnitId={selectedUnit?.id ?? null}
      unitStatus={unitStatus}
      initialReleases={releasesResult.data?.data ?? []}
      changeCountsByReleaseId={changeCountsByReleaseId}
      canManageReleases={canManageReleases}
      unitNamesBySoftwareEntityId={unitNamesBySoftwareEntityId}
    />
  )
}

export default async function ProjectReleasesPage({
  params,
  searchParams,
}: {
  params: Promise<{ projectId: string }>
  searchParams: Promise<{ unit?: string }>
}) {
  const access = await requireAppAccess({
    module: 'projects',
    permission: 'projects.view',
  })
  const { orgId } = await requireProjectsContext()
  const [{ projectId }, query] = await Promise.all([params, searchParams])

  return (
    <Page>
      <ProjectBreadcrumb projectId={projectId} />
      <ProjectTabs projectId={projectId} />
      <PageTitle>Releases</PageTitle>
      <Suspense fallback={<Skeleton className="h-64" />}>
        <ReleasesTabData
          orgId={orgId}
          projectId={projectId}
          requestedUnitId={query.unit}
          canManageReleases={canAccess(access, 'releases.manage')}
        />
      </Suspense>
    </Page>
  )
}
