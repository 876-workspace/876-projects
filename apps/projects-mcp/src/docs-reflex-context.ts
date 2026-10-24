import type { ProjectsOperatorClient } from '@876/projects/operator'

export async function relevantDocsForWork(
  client: ProjectsOperatorClient,
  organizationId: string,
  projectId: string,
  topic: string
): Promise<{
  docs?: string
  docsNotice?: string
}> {
  try {
    const result = await client.docs.areaContext(organizationId, projectId, {
      topic: topic.slice(0, 300),
      scopeHints: [],
    })
    if (result.error)
      return {
        docsNotice: `Docs needs attention (${result.error.code}); implementation can continue.`,
      }
    return {
      docs: `docs: ${result.data.pages.length} units cover these paths, ${result.data.entities.filter((entity) => !entity.docPageId).length} missing`,
    }
  } catch {
    return {
      docsNotice:
        'Docs context is unavailable; implementation can continue and reconciliation can retry.',
    }
  }
}
