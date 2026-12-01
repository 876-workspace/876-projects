import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { canAccess } from '@/lib/auth/access-context'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { projectMetadata } from '@/lib/metadata/record-titles'
import {
  Page,
  PageDescription,
  PageHeader,
  PageTitle,
} from '@/design-system/layout/page'
import { ProjectBreadcrumb } from '../_components/project-breadcrumb.js'
import { ProjectTabs } from '../_components/project-tabs.js'
import {
  ProjectContextView,
  type EntityWithDetail,
} from '@/features/projects/context/project-context-view'
import { Callout } from '@/design-system/data/callout'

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
      <Callout tone="negative" role="alert" label="Project could not be loaded">
        {projectResult.error?.message ?? 'Please try again.'}
      </Callout>
    )
  }

  const pinIdByEntity = new Map(
    (pinsResult.data?.data ?? [])
      .filter(
        (pin) =>
          pin.kind === 'internal' && pin.target?.type === 'software-entity'
      )
      .map((pin) => [pin.target!.id, pin.id] as const)
  )

  // Details load on expand in the browser; the page makes no per-entity call.
  const entities: EntityWithDetail[] = (entitiesResult.data?.data ?? []).map(
    (entity) => ({ entity, pinId: pinIdByEntity.get(entity.id) ?? null })
  )

  const sources = (sourcesResult.data ?? []).map((entry) => ({
    id: entry.source.key,
    key: entry.source.key,
    name: entry.source.rootPath ?? entry.source.key,
    repositoryUrl: entry.source.vcs?.remoteUrl ?? undefined,
  }))

  return (
    <Page>
      <ProjectBreadcrumb projectId={projectId} />
      <ProjectTabs projectId={projectId} />
      <PageHeader>
        <PageTitle>{`${projectResult.data.name} Context`}</PageTitle>
        <PageDescription>
          Project-scoped software entities, architecture, relations, and
          sources.
        </PageDescription>
      </PageHeader>

      <div>
        <ProjectContextView
          projectId={projectId}
          entities={entities}
          sources={sources}
          canEdit={canAccess(access, 'projects.edit')}
        />
      </div>
    </Page>
  )
}
