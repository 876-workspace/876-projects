import 'server-only'

import { projects } from '@/lib/clients/projects'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { DeliveryArtifactStrip } from './delivery-artifact-strip'

export async function LinkedDocumentsData({
  orgId,
  projectId,
  issueId,
  runId,
}: {
  orgId: string
  projectId: string
  issueId?: string
  runId?: string
}) {
  const result = await projects.wiki.summaries(orgId, projectId, {
    issueId,
    implementationRunId: runId,
    limit: 25,
  })
  if (result.error)
    return (
      <ProjectsNotice
        title="Documents could not be loaded"
        description={result.error.message}
      />
    )
  return (
    <DeliveryArtifactStrip
      key={`${issueId ?? ''}:${runId ?? ''}:${result.data.data.map((page) => `${page.id}:${page.updatedAt}`).join(',')}`}
      projectId={projectId}
      issueId={issueId}
      runId={runId}
      pages={result.data.data}
      hasMore={result.data.has_more}
    />
  )
}
