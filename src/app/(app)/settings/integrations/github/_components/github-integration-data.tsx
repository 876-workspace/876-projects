import { projects } from '@/lib/clients/projects'
import { GitHubIntegrationsManager } from '@/features/projects/components/github-integrations-manager'
import { Callout } from '@/design-system/data/callout'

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
      <Callout
        tone="negative"
        role="alert"
        label="GitHub overview could not be loaded"
      >
        {overviewResult.error.message}
      </Callout>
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
