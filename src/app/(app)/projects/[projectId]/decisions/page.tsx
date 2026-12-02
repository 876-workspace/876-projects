import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { projectMetadata } from '@/lib/metadata/record-titles'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { Callout } from '@/design-system/data/callout'
import { ResourceToolbar } from '@/design-system/data/resource-toolbar'
import { ViewHeading } from '@/design-system/data/view-heading'
import { Page } from '@/design-system/layout/page'
import { ProjectBreadcrumb } from '../_components/project-breadcrumb.js'
import { ProjectTabs } from '../_components/project-tabs.js'
import { DecisionLog } from '@/features/decisions/decision-log'
import { DecisionInboxView } from '@/features/projects/decisions/decision-inbox-view'

export async function generateMetadata({
  params,
}: {
  params: Promise<{ projectId: string }>
}): Promise<Metadata> {
  return projectMetadata(params, 'Decisions')
}

const ALL_STATUSES = ['proposed', 'accepted', 'rejected', 'superseded']

export default async function ProjectDecisionsPage({
  params,
  searchParams,
}: {
  params: Promise<{ projectId: string }>
  searchParams: Promise<{ view?: string }>
}) {
  await requireAppAccess({
    module: 'delivery',
    permission: 'projects.view',
  })
  const { orgId } = await requireProjectsContext()
  const { projectId } = await params
  const showLog = (await searchParams).view === 'all'

  const projectResult = await projects.projects.retrieve(orgId, projectId)
  if (projectResult.error?.code === 'projects/project-not-found') notFound()
  if (projectResult.error || !projectResult.data) {
    return (
      <Page>
        <Callout
          tone="negative"
          role="alert"
          label="Project could not be loaded"
        >
          {projectResult.error?.message ?? 'Please try again.'}
        </Callout>
      </Page>
    )
  }

  const id = projectResult.data.id
  const base = `/projects/${encodeURIComponent(projectId)}/decisions`
  const titleView = (
    <ViewHeading
      label={`${projectResult.data.name} Decisions`}
      paramKey="view"
      basePath={base}
      defaultValue="inbox"
      value={showLog ? 'all' : 'inbox'}
      views={[
        { value: 'inbox', label: 'Inbox', href: base },
        { value: 'all', label: 'All decisions', href: `${base}?view=all` },
      ]}
    />
  )

  if (showLog) {
    const all = await projects.delivery.decisions.listForProject(orgId, id, {
      status: ALL_STATUSES,
    })
    if (all.error || !all.data) {
      return (
        <Page>
          <Callout
            tone="negative"
            role="alert"
            label="Decisions could not be loaded"
          >
            {all.error?.message ?? 'Please try again.'}
          </Callout>
        </Page>
      )
    }

    return (
      <Page>
        <ProjectBreadcrumb projectId={projectId} />
        <ProjectTabs projectId={projectId} />
        <div className="mt-4">
          <DecisionLog
            projectId={projectId}
            decisions={all.data.data}
            titleView={titleView}
            description="Review architecture and design choices proposed by agents."
          />
        </div>
      </Page>
    )
  }

  const [proposed, accepted, replaced, glossary] = await Promise.all([
    projects.delivery.decisions.listForProject(orgId, id, {
      status: ['proposed'],
    }),
    projects.delivery.decisions.listForProject(orgId, id, {
      status: ['accepted'],
    }),
    projects.delivery.decisions.listForProject(orgId, id, {
      status: ['superseded'],
    }),
    projects.knowledge.glossaryTerms
      .list(orgId, { project: id, limit: 50 })
      .catch(() => null),
  ])
  const failed = proposed.error ?? accepted.error ?? replaced.error
  if (failed || !proposed.data || !accepted.data || !replaced.data) {
    return (
      <Page>
        <Callout
          tone="negative"
          role="alert"
          label="Decisions could not be loaded"
        >
          {failed?.message ?? 'Please try again.'}
        </Callout>
      </Page>
    )
  }

  return (
    <Page>
      <ProjectBreadcrumb projectId={projectId} />
      <ProjectTabs projectId={projectId} />
      <div className="mt-4">
        <ResourceToolbar
          titleView={titleView}
          description="Review architecture and design choices proposed by agents."
        />
        <DecisionInboxView
          projectId={projectId}
          proposed={proposed.data.data}
          accepted={accepted.data.data}
          replaced={replaced.data.data}
          glossaryTerms={glossary?.data?.data ?? []}
        />
      </div>
    </Page>
  )
}
