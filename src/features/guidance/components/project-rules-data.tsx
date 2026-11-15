import { loadProjectRules } from '../load-guidance-data'
import { ProjectRulesSection } from './project-rules-section'

export async function ProjectRulesData({
  orgId,
  projectId,
  canEdit,
}: {
  orgId: string
  projectId: string
  canEdit: boolean
}) {
  const data = await loadProjectRules(orgId, projectId)
  return <ProjectRulesSection initialData={data} canEdit={canEdit} />
}
