import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { toUiWebhookEndpoint } from '@/lib/integration-mappers'
import { integration } from '@/lib/clients/integration'

import { ProjectsWebhookEndpointList } from './_components/webhook-endpoint-list.js'

export const metadata = { title: 'Webhooks' }

export default async function WebhooksPage() {
  await requireAppAccess({ module: 'projects', permission: 'projects.view' })
  await requireProjectsContext()
  const result = await integration.listWebhookEndpoints()

  return (
    <div className="flex min-w-0 flex-col">
      <ProjectsWebhookEndpointList
        endpoints={(result.data?.data ?? []).map(toUiWebhookEndpoint)}
        error={result.error}
      />
    </div>
  )
}
