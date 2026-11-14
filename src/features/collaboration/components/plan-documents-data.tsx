import { projects } from '@/lib/clients/projects'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { PlanDocuments } from './plan-documents.js'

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
  if (result.error) return <ProjectsNotice title={result.error.message} />
  return (
    <PlanDocuments
      key={planId}
      projectId={projectId}
      planId={planId}
      documents={result.data.data}
    />
  )
}
