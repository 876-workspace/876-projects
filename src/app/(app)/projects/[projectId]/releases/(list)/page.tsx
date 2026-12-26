import type { Metadata } from 'next'
import { Suspense } from 'react'

import { FailureNotice } from '@/design-system/data/failure-notice'
import { Skeleton } from '@/design-system/data/skeleton'
import { serveListRows } from '@/features/lists/load-list'
import { ReleasesList } from '@/features/lists/releases-list'
import { loadProjectOfIssues } from '@/features/projects/issues/issue-list-data'
import { ReleaseUnitPanel } from '@/features/projects/releases/release-unit-panel'
import { unitDisplayName } from '@/features/projects/releases/release-helpers'
import { canAccess } from '@/lib/auth/access-context'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { projectMetadata } from '@/lib/metadata/record-titles'

type Props = {
  params: Promise<{ projectId: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

export function generateMetadata({ params }: Props): Promise<Metadata> {
  return projectMetadata(params, 'Releases')
}

async function ReleaseUnitData({
  projectId,
  canManageReleases,
}: {
  projectId: string
  canManageReleases: boolean
}) {
  const { orgId } = await requireProjectsContext()
  const [units, software] = await Promise.all([
    projects.releaseUnits.list(orgId, projectId),
    projects.software.list(orgId, projectId, { limit: 100 }),
  ])
  if (units.error)
    return (
      <FailureNotice
        label="Release units could not be loaded"
        error={units.error}
      />
    )
  const names = new Map(
    (software.data?.data ?? []).map(({ id, name }) => [id, name])
  )
  const [first, ...others] = units.data.items.map((unit) => ({
    id: unit.id,
    name: names.get(unit.softwareEntityId) ?? unitDisplayName(unit),
  }))
  if (!first) return null
  const status = await projects.releaseUnits.status(orgId, projectId, first.id)
  return (
    <ReleaseUnitPanel
      projectId={projectId}
      units={[first, ...others]}
      initialStatus={status.data ?? null}
      canManageReleases={canManageReleases}
    />
  )
}

export default async function ProjectReleasesPage({
  params,
  searchParams,
}: Props) {
  const access = await requireAppAccess({
    module: 'projects',
    permission: 'projects.view',
  })
  const project = await loadProjectOfIssues((await params).projectId)
  // The layout says why the project is not there.
  if (project.error) return null
  const { id } = project.data
  const served = await serveListRows('projects.releases', await searchParams, {
    project: id,
  })
  return (
    <ReleasesList served={served}>
      <Suspense fallback={<Skeleton className="h-28" />}>
        <ReleaseUnitData
          projectId={id}
          canManageReleases={canAccess(access, 'releases.manage')}
        />
      </Suspense>
    </ReleasesList>
  )
}
