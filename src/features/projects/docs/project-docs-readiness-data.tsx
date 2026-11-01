import * as tenants from '@/server/modules/tenants/index'
import * as projectsModule from '@/server/modules/projects/index'
import {
  getDocsPageProvenance,
  getProjectDocsReadiness,
} from '@/server/modules/projects/project-docs.service'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { ProjectDocsReadiness } from './project-docs-readiness.js'
import {
  TracesToSection,
  type TraceLinkItem,
} from '@/features/projects/traces/traces-to-section'

export async function ProjectDocsReadinessData({
  orgId,
  projectId,
}: {
  orgId: string
  projectId: string
}) {
  const tenant = await tenants.resolveTenant(orgId)
  if (!tenant) return null
  const project = await projectsModule.resolveProject(tenant.id, projectId)
  if (!project) return null

  const result = await getProjectDocsReadiness(tenant.id, project.id)
  if (result.error || !result.data) {
    return (
      <ProjectsNotice
        title="Documentation readiness could not be loaded"
        description={result.error?.message ?? 'Please try again.'}
      />
    )
  }

  return <ProjectDocsReadiness projectId={project.id} data={result.data} />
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
  const tenant = await tenants.resolveTenant(orgId)
  if (!tenant) return null
  const project = await projectsModule.resolveProject(tenant.id, projectId)
  if (!project) return null

  const provenance = await getDocsPageProvenance(tenant.id, project.id, pageId)
  const items: TraceLinkItem[] = []

  if (provenance.entity) {
    items.push({
      id: provenance.entity.id,
      kind: 'context',
      label: provenance.entity.name,
      href: `/projects/${encodeURIComponent(project.id)}/context`,
    })
  }
  if (provenance.plan) {
    items.push({
      id: provenance.plan.id,
      kind: 'plan',
      label: provenance.plan.title,
      href: `/projects/${encodeURIComponent(project.id)}/plans/${encodeURIComponent(provenance.plan.id)}`,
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
      label: `Run #${provenance.run.number}`,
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
