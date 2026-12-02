import { projects } from '@/lib/clients/projects'
import { PlanDocuments } from './plan-documents.js'
import { Callout } from '@/design-system/data/callout'

export async function PlanDocumentsData({
  orgId,
  projectId,
  planId,
}: {
  orgId: string
  projectId: string
  planId: string
}) {
  const result = await projects.plans.documents.list(orgId, planId)
  if (result.error)
    return (
      <Callout tone="negative" role="alert">
        {result.error.message}
      </Callout>
    )
  return (
    <PlanDocuments
      key={planId}
      projectId={projectId}
      planId={planId}
      documents={result.data.data}
    />
  )
}
