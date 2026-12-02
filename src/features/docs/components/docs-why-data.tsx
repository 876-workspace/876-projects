import { projects } from '@/lib/clients/projects'
import { DocsWhyPanel } from './docs-why-panel'
import type { DocsWhy } from '@876/projects/contracts'
import { Callout } from '@/design-system/data/callout'

export async function DocsWhyData({
  orgId,
  projectId,
  entityId,
  pageId,
}: {
  orgId: string
  projectId: string
  entityId?: string | null
  pageId?: string
}) {
  const [why, linked] = await Promise.all([
    entityId ? projects.docs.why(orgId, projectId, entityId) : null,
    pageId
      ? projects.delivery.decisions.references.forTarget(orgId, {
          targetType: 'doc',
          targetId: pageId,
        })
      : null,
  ])
  const decisions = new Map<string, DocsWhy['decisions'][number]>()
  for (const item of linked?.data ?? []) {
    const { id, displayId, title, status } = item.decision
    decisions.set(id, {
      id,
      displayId,
      title,
      status,
      supersededBy: null,
      background: [],
    })
  }
  for (const decision of why?.data?.decisions ?? [])
    decisions.set(decision.id, decision)
  if (!decisions.size && why?.error)
    return (
      <Callout tone="negative" role="alert">
        {why.error.message}
      </Callout>
    )
  if (!decisions.size && !why?.data) return null
  return (
    <DocsWhyPanel
      data={{
        object: 'projects.docs-why',
        ...why?.data,
        decisions: [...decisions.values()],
        statements: why?.data?.statements ?? [],
        changedBy: why?.data?.changedBy ?? [],
      }}
      projectId={projectId}
      moduleRef={entityId ?? undefined}
    />
  )
}
