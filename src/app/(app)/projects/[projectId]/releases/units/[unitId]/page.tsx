import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { Suspense } from 'react'
import type { ChangeEntry } from '@876/projects/contracts'

import {
  ReleaseUnitView,
  type UnitDependencyRow,
} from '@/features/projects/releases/release-unit-view'
import type { UnitConsumerImpactRow } from '@/features/projects/releases/release-helpers'
import { canAccess } from '@/lib/auth/access-context'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { projectMetadata } from '@/lib/metadata/record-titles'

import { ProjectBreadcrumb } from '../../../_components/project-breadcrumb.js'
import { ProjectTabs } from '../../../_components/project-tabs.js'
import { Callout } from '@/design-system/data/callout'
import { Page, PageBack, PageTitle } from '@/design-system/layout/page'
import { Skeleton } from '@/design-system/data/skeleton'

export async function generateMetadata({
  params,
}: {
  params: Promise<{ projectId: string; unitId: string }>
}): Promise<Metadata> {
  return projectMetadata(params, 'Release unit')
}

async function ReleaseUnitData({
  orgId,
  projectId,
  unitId,
  canCreateGoal,
}: {
  orgId: string
  projectId: string
  unitId: string
  canCreateGoal: boolean
}) {
  const [
    projectResult,
    statusResult,
    releasesResult,
    unitsResult,
    entriesResult,
    allProjectsResult,
  ] = await Promise.all([
    projects.projects.retrieve(orgId, projectId),
    projects.releaseUnits.status(orgId, projectId, unitId),
    projects.releases.list(orgId, projectId, { unit: unitId, limit: 100 }),
    projects.releaseUnits.list(orgId, projectId),
    projects.changeEntries.list(orgId, projectId, unitId),
    projects.projects.list(orgId, { limit: 100 }),
  ])

  if (
    projectResult.error?.code === 'projects/project-not-found' ||
    statusResult.error?.code === 'projects/release-unit-not-found'
  )
    notFound()

  if (statusResult.error || !statusResult.data)
    return (
      <Callout
        tone="negative"
        role="alert"
        label="Release unit could not be loaded"
      >
        {statusResult.error?.message ?? 'Unknown error'}
      </Callout>
    )

  const unit = statusResult.data.unit
  const softwareDetailResult = await projects.software.detail(
    orgId,
    projectId,
    unit.softwareEntityId
  )
  const unitName = softwareDetailResult.data?.entity.name
  const unitsBySoftwareEntityId = new Map(
    (unitsResult.data?.items ?? []).map((item) => [item.softwareEntityId, item])
  )
  const projectNamesById = new Map<string, string>(
    (allProjectsResult.data?.data ?? []).map((p) => [p.id, p.name])
  )
  if (projectResult.data) {
    projectNamesById.set(projectResult.data.id, projectResult.data.name)
  }

  const uses: UnitDependencyRow[] = (softwareDetailResult.data?.relations ?? [])
    .filter((relation) => relation.fromEntityId === unit.softwareEntityId)
    .map((relation) => {
      const targetUnit = unitsBySoftwareEntityId.get(relation.relatedEntity.id)
      const targetProjectId = relation.otherProject?.id ?? projectId
      return {
        id: relation.id,
        projectId: targetProjectId,
        projectName:
          relation.otherProject?.name ??
          projectNamesById.get(targetProjectId) ??
          targetProjectId,
        unitId: targetUnit?.id ?? null,
        unitName: relation.relatedEntity.name,
        relationType: relation.type,
        note: relation.note,
      }
    })

  const consumers: UnitConsumerImpactRow[] = statusResult.data.consumers.map(
    (consumer) => ({
      ...consumer,
      projectName:
        projectNamesById.get(consumer.unit.projectId) ??
        consumer.unit.projectId,
    })
  )

  const entriesByReleaseId: Record<string, ChangeEntry[]> = {}
  for (const entry of entriesResult.data ?? []) {
    if (!entry.releaseId) continue
    entriesByReleaseId[entry.releaseId] = [
      ...(entriesByReleaseId[entry.releaseId] ?? []),
      entry,
    ]
  }

  return (
    <ReleaseUnitView
      projectId={projectId}
      unit={unit}
      unitName={unitName}
      status={statusResult.data}
      releases={releasesResult.data?.data ?? []}
      uses={uses}
      consumers={consumers}
      entriesByReleaseId={entriesByReleaseId}
      canCreateGoal={canCreateGoal}
    />
  )
}

export default async function ProjectReleaseUnitPage({
  params,
}: {
  params: Promise<{ projectId: string; unitId: string }>
}) {
  const access = await requireAppAccess({
    module: 'projects',
    permission: 'projects.view',
  })
  const { orgId } = await requireProjectsContext()
  const { projectId, unitId } = await params

  return (
    <Page>
      <PageBack
        href={`/projects/${encodeURIComponent(projectId)}/releases`}
        label="Releases"
      />
      <ProjectBreadcrumb projectId={projectId} />
      <ProjectTabs projectId={projectId} />
      <PageTitle>Release unit</PageTitle>
      <Suspense fallback={<Skeleton className="h-64" />}>
        <ReleaseUnitData
          orgId={orgId}
          projectId={projectId}
          unitId={unitId}
          canCreateGoal={
            canAccess(access, 'releases.manage') &&
            canAccess(access, 'projects.create')
          }
        />
      </Suspense>
    </Page>
  )
}
