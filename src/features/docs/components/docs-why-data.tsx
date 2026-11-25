import { projects } from '@/lib/clients/projects'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { DocsWhyPanel } from './docs-why-panel'

export async function DocsWhyData({
  orgId,
  projectId,
  entityId,
}: {
  orgId: string
  projectId: string
  entityId: string
}) {
  const result = await projects.docs.why(orgId, projectId, entityId)
  if (result.error) return <ProjectsNotice title={result.error.message} />
  return <DocsWhyPanel
      data={result.data}
      projectId={projectId}
      moduleRef={entityId}
    />
}
