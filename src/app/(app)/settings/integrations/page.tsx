import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { toUiIntegrationClient } from '@/lib/integration-mappers'
import { integration } from '@/lib/clients/integration'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

import { ProjectsIntegrationClientList } from './_components/integration-client-list.js'
import { IntegrationClientsManager } from './_components/integration-clients-manager.js'

export const metadata = { title: 'Integrations' }

export default async function IntegrationsPage() {
  await requireAppAccess({ module: 'integrations', permission: 'projects.view' })
  const { orgId } = await requireProjectsContext()
  const result = await integration.listClients(orgId)

  const clients = (result.data ?? []).map(toUiIntegrationClient)

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <ProjectsPageHeader
        title="Integrations"
        description="Integration clients call the Projects API with scoped credentials. Secrets are shown once when a client is created and never again."
        actions={
          <div className="flex items-center gap-2">
            <ProjectsButton href="/settings/integrations/github">
              GitHub App
            </ProjectsButton>
            <ProjectsButton href="/settings/integrations/new">
              New client
            </ProjectsButton>
          </div>
        }
      />
      {result.error ? (
        <ProjectsNotice
          title="Integration clients could not be loaded"
          description={result.error.message}
        />
      ) : null}
      <div className="flex min-w-0 flex-col gap-6">
        <ProjectsIntegrationClientList
          clients={clients}
          revokeActionBase="/api/integration-clients"
        />
        <IntegrationClientsManager clients={clients} />
      </div>
    </div>
  )
}
