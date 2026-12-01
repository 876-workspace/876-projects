import { projects } from '@/lib/clients/projects'
import { placementLabelsByPageKey } from '@/features/docs/docs-catalog'
import { loadAllDocsMenus } from '@/features/docs/docs-unit-data'
import { ProjectDocsReadiness } from './project-docs-readiness.js'
import {
  TracesToSection,
  type TraceLinkItem,
} from '@/features/projects/traces/traces-to-section'
import { runLabel } from '@/features/delivery/lib/run-label'
import { Callout } from '@/design-system/data/callout'

function isScopeMissing(code: string | undefined) {
  return (
    code === 'projects/tenant-not-found' ||
    code === 'projects/project-not-found'
  )
}

export async function ProjectDocsReadinessData({
  orgId,
  projectId,
}: {
  orgId: string
  projectId: string
}) {
  const [result, all] = await Promise.all([
    projects.projects.docsReadiness(orgId, projectId),
    loadAllDocsMenus(orgId, projectId),
  ])
  if (isScopeMissing(result.error?.code)) return null
  if (result.error || !result.data) {
    return (
      <Callout
        tone="negative"
        role="alert"
        label="Documentation readiness could not be loaded"
      >
        {result.error?.message ?? 'Please try again.'}
      </Callout>
    )
  }

  return (
    <ProjectDocsReadiness
      projectId={result.data.projectId}
      data={result.data}
      placements={
        all
          ? Object.fromEntries(placementLabelsByPageKey(all.catalog, all.menus))
          : {}
      }
    />
  )
}

export async function DocsPageProvenanceData({
  orgId,
  projectId,
  pageId,
}: {
  orgId: string
  projectId: string
  pageId: string
}) {
  const result = await projects.projects.docsPageProvenance(
    orgId,
    projectId,
    pageId
  )
  if (isScopeMissing(result.error?.code)) return null
  if (result.error || !result.data) {
    return (
      <Callout tone="negative" role="alert" label="Traces could not be loaded">
        {result.error?.message ?? 'Please try again.'}
      </Callout>
    )
  }
  const provenance = result.data
  const resolvedProjectId = provenance.projectId
  const items: TraceLinkItem[] = []

  if (provenance.entity) {
    items.push({
      id: provenance.entity.id,
      kind: 'context',
      label: provenance.entity.name,
      href: `/projects/${encodeURIComponent(resolvedProjectId)}/context`,
    })
  }
  if (provenance.plan) {
    items.push({
      id: provenance.plan.id,
      kind: 'plan',
      label: provenance.plan.title,
      href: `/projects/${encodeURIComponent(resolvedProjectId)}/plans/${encodeURIComponent(provenance.plan.id)}`,
    })
  }
  if (provenance.issue) {
    items.push({
      id: provenance.issue.id,
      kind: 'issue',
      label: provenance.issue.identifier,
      meta: provenance.issue.title,
      href: `/issues/${encodeURIComponent(provenance.issue.id)}`,
    })
  }
  if (provenance.run) {
    items.push({
      id: provenance.run.id,
      kind: 'run',
      label: runLabel({
        issueIdentifier: provenance.issue?.identifier,
        title: provenance.run.title,
        number: provenance.run.number,
      }),
      meta: provenance.run.title,
      href: `/runs/${encodeURIComponent(provenance.run.id)}`,
    })
  }
  if (provenance.report && provenance.run) {
    items.push({
      id: provenance.report.id,
      kind: 'report',
      label: provenance.report.title,
      href: `/runs/${encodeURIComponent(provenance.run.id)}?section=reports`,
    })
  }

  return <TracesToSection items={items} title="Traces to" />
}
