import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { projectMetadata } from '@/lib/metadata/record-titles'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { Callout } from '@/design-system/data/callout'
import { PageHeader } from '@/design-system/adaptive/page-header/page-header'
import { ViewHeading } from '@/design-system/data/view-heading'
import { Page } from '@/design-system/layout/page'
import { ProjectBreadcrumb } from '../_components/project-breadcrumb.js'
import { ProjectTabs } from '../_components/project-tabs.js'
import { resolveListView } from '@/lib/personalization/list-view'
import { DECISION_STATUSES } from '@876/projects/contracts'
import { DECISION_STATUS_LABEL } from '@/features/decisions/decision-status'
import { DecisionLog } from '@/features/decisions/decision-log'
import { DecisionInboxView } from '@/features/projects/decisions/decision-inbox-view'

export async function generateMetadata({
  params,
}: {
  params: Promise<{ projectId: string }>
}): Promise<Metadata> {
  return projectMetadata(params, 'Decisions')
}

const STATUS_VIEWS = [
  { value: 'inbox', label: 'Inbox' },
  { value: 'all', label: 'All decisions' },
  ...Object.entries(DECISION_STATUS_LABEL).map(([value, label]) => ({
    value,
    label,
  })),
]

export default async function ProjectDecisionsPage({
  params,
  searchParams,
}: {
  params: Promise<{ projectId: string }>
  searchParams: Promise<{ status?: string }>
}) {
  await requireAppAccess({
    module: 'delivery',
    permission: 'projects.view',
  })
  const { orgId } = await requireProjectsContext()
  const { projectId } = await params
  const { status } = await searchParams
  const selected = await resolveListView(
    'decisions.status',
    status,
    STATUS_VIEWS,
    'inbox'
  )
  const showLog = selected.value !== 'inbox'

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
      titleDropdown
      label={`${projectResult.data.name} Decisions`}
      basePath={base}
      defaultValue="inbox"
      resource="decisions.status"
      initialPreference={selected.preference}
      value={selected.value}
      views={STATUS_VIEWS}
    />
  )

  if (showLog) {
    const all = await projects.delivery.decisions.listForProject(orgId, id, {
      status:
        selected.value === 'all' ? [...DECISION_STATUSES] : [selected.value],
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
        <PageHeader.Root>
          <PageHeader.Title>
            {titleView}
            <p className="sr-only">Review architecture and design choices proposed by agents.</p>
          </PageHeader.Title>
        </PageHeader.Root>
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
