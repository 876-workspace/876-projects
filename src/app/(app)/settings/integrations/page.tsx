import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { toUiIntegrationClient } from '@/lib/integration-mappers'
import { integration } from '@/lib/clients/integration'

import { ProjectsIntegrationClientList } from './_components/integration-client-list.js'

export const metadata = { title: 'Integrations' }

export default async function IntegrationsPage() {
  await requireAppAccess({
    module: 'integrations',
    permission: 'projects.view',
  })
  const { orgId } = await requireProjectsContext()
  const result = await integration.listClients(orgId)

  const clients = (result.data ?? []).map(toUiIntegrationClient)

  return (
    <div className="flex min-w-0 flex-col">
      <ProjectsIntegrationClientList clients={clients} error={result.error} />
    </div>
  )
}
