import 'server-only'

import { projects } from '@/lib/clients/projects'
import { loadMemberLabels } from '@/features/projects/member-labels'
import { DeliveryArtifactStrip } from './delivery-artifact-strip.js'
import { Callout } from '@/design-system/data/callout'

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
  const [result, members, executions] = await Promise.all([
    projects.plans.summaries(orgId, projectId, {
      issueId,
      runId: runId,
      limit: 25,
    }),
    loadMemberLabels(orgId),
    runId
      ? projects.delivery.executions.list(orgId, runId)
      : Promise.resolve(null),
  ])
  if (result.error)
    return (
      <Callout
        tone="negative"
        role="alert"
        label="Documents could not be loaded"
      >
        {result.error.message}
      </Callout>
    )
  return (
    <DeliveryArtifactStrip
      key={`${issueId ?? ''}:${runId ?? ''}:${result.data.data.map((page) => `${page.id}:${page.updatedAt}`).join(',')}`}
      projectId={projectId}
      issueId={issueId}
      runId={runId}
      pages={result.data.data}
      hasMore={result.data.has_more}
      executions={executions?.data?.data ?? []}
      userLabels={members.labels}
    />
  )
}
