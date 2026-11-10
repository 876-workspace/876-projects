import { projects } from '@/lib/clients/projects'
import { docsPageHref } from '@/features/docs/docs-tree'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { TracesToSection, type TraceLinkItem } from './traces-to-section.js'
import { runLabel } from '@/features/delivery/lib/run-label'

export async function IssueTracesToData({
  orgId,
  issueId,
  projectId,
}: {
  orgId: string
  issueId: string
  projectId: string | null
}) {
  if (!projectId) return null
  const result = await projects.issues.traces(orgId, issueId)
  if (
    result.error?.code === 'projects/tenant-not-found' ||
    result.error?.code === 'projects/issue-not-found'
  )
    return null
  if (result.error || !result.data) {
    return (
      <ProjectsNotice
        title="Traces could not be loaded"
        description={result.error?.message ?? 'Please try again.'}
      />
    )
  }
  const { entityLinks, planLinks, runs, criteriaCount, docLinks } = result.data

  const items: TraceLinkItem[] = []

  for (const link of entityLinks) {
    items.push({
      id: link.entity.id,
      kind: 'context',
      label: link.entity.name,
      href: `/projects/${encodeURIComponent(projectId)}/context`,
    })
  }

  for (const link of planLinks) {
    items.push({
      id: link.plan.id,
      kind: 'plan',
      label: link.plan.title,
      href: `/projects/${encodeURIComponent(projectId)}/plans/${encodeURIComponent(link.plan.id)}`,
    })
  }

  for (const run of runs) {
    items.push({
      id: run.id,
      kind: 'run',
      label: runLabel({
        title: run.title,
        number: run.number,
      }),
      meta: run.status,
      href: `/runs/${encodeURIComponent(run.id)}`,
    })
  }

  const totalChecks =
    criteriaCount + runs.reduce((sum, r) => sum + r._count.verifications, 0)
  if (totalChecks > 0) {
    items.push({
      id: `ver:${issueId}`,
      kind: 'verification',
      label: `${totalChecks} ${totalChecks === 1 ? 'item' : 'items'}`,
      href: `/projects/${encodeURIComponent(projectId)}/verification`,
    })
  }

  const docsBase = `/projects/${encodeURIComponent(projectId)}/docs`
  for (const link of docLinks) {
    items.push({
      id: link.page.id,
      kind: 'doc',
      label: link.page.title,
      href: docsPageHref(docsBase, link.page.key),
    })
  }

  return <TracesToSection items={items} title="Traces to" />
}
