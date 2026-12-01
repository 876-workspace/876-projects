import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { projectMetadata } from '@/lib/metadata/record-titles'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectBreadcrumb } from '../_components/project-breadcrumb.js'
import { ProjectTabs } from '../_components/project-tabs.js'
import { DecisionLog } from '@/features/decisions/decision-log'
import { DecisionInboxView } from '@/features/projects/decisions/decision-inbox-view'
import { Callout } from '@/design-system/data/callout'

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
      <Callout tone="negative" role="alert" label="Project could not be loaded">
        {projectResult.error?.message ?? 'Please try again.'}
      </Callout>
    )
  }

  const id = projectResult.data.id
  const base = `/projects/${encodeURIComponent(projectId)}/decisions`
  const tabClass = (active: boolean) =>
    `inline-flex min-h-[44px] items-center border-b-2 px-3 text-sm font-medium ${active ? 'border-info text-fg' : 'text-fg-muted border-transparent'}`
  const tabs = (
    <nav aria-label="Decision views" className="flex gap-2">
      <Link
        href={base}
        className={tabClass(!showLog)}
        aria-current={showLog ? undefined : 'page'}
      >
        Inbox
      </Link>
      <Link
        href={`${base}?view=all`}
        className={tabClass(showLog)}
        aria-current={showLog ? 'page' : undefined}
      >
        All decisions
      </Link>
    </nav>
  )

  let content
  if (showLog) {
    const all = await projects.delivery.decisions.listForProject(orgId, id, {
      status: ALL_STATUSES,
    })
    if (all.error || !all.data) {
      return (
        <Callout
          tone="negative"
          role="alert"
          label="Decisions could not be loaded"
        >
          {all.error?.message ?? 'Please try again.'}
        </Callout>
      )
    }
    content = <DecisionLog projectId={projectId} decisions={all.data.data} />
  } else {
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
        <Callout
          tone="negative"
          role="alert"
          label="Decisions could not be loaded"
        >
          {failed?.message ?? 'Please try again.'}
        </Callout>
      )
    }
    content = (
      <DecisionInboxView
        projectId={projectId}
        proposed={proposed.data.data}
        accepted={accepted.data.data}
        replaced={replaced.data.data}
        glossaryTerms={glossary?.data?.data ?? []}
      />
    )
  }

  return (
    <div className="projects-page">
      <ProjectBreadcrumb projectId={projectId} />
      <ProjectTabs projectId={projectId} />
      <ProjectsPageHeader
        title={`${projectResult.data.name} Decisions`}
        description="Review architecture and design choices proposed by agents."
      />
      <div className="mt-4 flex flex-col gap-4">
        {tabs}
        {content}
      </div>
    </div>
  )
}
