import 'server-only'

import { AppError } from '@876/ui/app-error'
import { projects } from '@/lib/clients/projects'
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
      <AppError
        title="Documents could not be loaded"
        error={result.error}
        variant="banner"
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
