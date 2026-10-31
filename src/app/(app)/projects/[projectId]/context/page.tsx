import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { canAccess } from '@/lib/auth/access-context'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { projectMetadata } from '@/lib/metadata/record-titles'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { ProjectBreadcrumb } from '../_components/project-breadcrumb.js'
import { ProjectTabs } from '../_components/project-tabs.js'
import {
  ProjectContextView,
  type EntityWithDetail,
} from '@/features/projects/context/project-context-view'

export async function generateMetadata({
  params,
}: {
  params: Promise<{ projectId: string }>
}): Promise<Metadata> {
  return projectMetadata(params, 'Context')
}

export default async function ProjectContextPage({
  params,
}: {
  params: Promise<{ projectId: string }>
}) {
  const access = await requireAppAccess({
    module: 'projects',
    permission: 'projects.view',
  })
  const { orgId } = await requireProjectsContext()
  const { projectId } = await params

  const [projectResult, entitiesResult, sourcesResult, pinsResult] =
    await Promise.all([
      projects.projects.retrieve(orgId, projectId),
      projects.software.list(orgId, projectId, { limit: 100 }),
      projects.software.sources(orgId, projectId),
      projects.resourcePins.list(orgId, projectId),
    ])

  if (projectResult.error?.code === 'projects/project-not-found') notFound()
  if (projectResult.error || !projectResult.data) {
    return (
      <ProjectsNotice
        title="Project could not be loaded"
        description={projectResult.error?.message ?? 'Please try again.'}
      />
    )
  }

  const pinnedTargetIds = new Set(
    (pinsResult.data?.data ?? [])
      .filter((p) => p.kind === 'internal' && p.targetType === 'software-entity')
      .map((p) => p.targetId)
  )

  const entityList = entitiesResult.data?.data ?? []
  const detailedEntities: EntityWithDetail[] = await Promise.all(
    entityList.map(async (entity) => {
      const detailResult = await projects.software.detail(orgId, projectId, entity.id)
      return {
        entity,
        detail: detailResult.data ?? undefined,
        isPinned: pinnedTargetIds.has(entity.id),
      }
    })
  )

  const sources = (sourcesResult.data?.data ?? []).map((src) => ({
    id: src.id,
    key: src.key,
    name: src.name,
    repositoryUrl: src.repositoryUrl,
  }))

  return (
    <div className="projects-page">
      <ProjectBreadcrumb projectId={projectId} />
      <ProjectTabs projectId={projectId} />
      <ProjectsPageHeader
        title={`${projectResult.data.name} Context`}
        description="Project-scoped software entities, architecture, relations, and sources."
      />

      <div className="mt-4">
        <ProjectContextView
          projectId={projectId}
          entities={detailedEntities}
          sources={sources}
          canEdit={canAccess(access, 'projects.edit')}
        />
      </div>
    </div>
  )
}
