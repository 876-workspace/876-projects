import type { ProjectsOperatorClient } from '@876/projects/operator'
import type { DocsAreaContext } from '@876/projects/contracts'

export async function relevantDocsForWork(
  client: ProjectsOperatorClient,
  organizationId: string,
  projectId: string,
  topic: string
): Promise<{
  docs?: DocsAreaContext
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
    return result.data.pages.length || result.data.entities.length
      ? { docs: result.data }
      : {}
  } catch {
    return {
      docsNotice:
        'Docs context is unavailable; implementation can continue and reconciliation can retry.',
    }
  }
}
