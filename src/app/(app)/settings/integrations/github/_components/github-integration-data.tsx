import { projects } from '@/lib/clients/projects'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { GitHubIntegrationsManager } from '@/features/projects/components/github-integrations-manager'

export async function GitHubIntegrationData({
  orgId,
  canEdit,
}: {
  orgId: string
  canEdit: boolean
}) {
  const [overviewResult, shadowResult, userLinksResult] = await Promise.all([
    projects.code.getOverview(orgId),
    projects.code.listShadowResults(orgId),
    projects.code.listUserLinks(orgId),
  ])

  if (overviewResult.error) {
    return (
      <ProjectsNotice
        title="GitHub overview could not be loaded"
        description={overviewResult.error.message}
      />
    )
  }

  return (
    <GitHubIntegrationsManager
      overview={overviewResult.data}
      shadowResults={shadowResult.data ?? []}
      userLinks={userLinksResult.data?.data ?? []}
      canEdit={canEdit}
    />
  )
}
