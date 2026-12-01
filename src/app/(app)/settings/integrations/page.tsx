import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { toUiIntegrationClient } from '@/lib/integration-mappers'
import { integration } from '@/lib/clients/integration'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'

import { ProjectsIntegrationClientList } from './_components/integration-client-list.js'
import { IntegrationClientsManager } from './_components/integration-clients-manager.js'
import { buttonVariants } from '@/design-system/primitives/button'
import { Callout } from '@/design-system/data/callout'
import Link from 'next/link'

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
    <div className="flex min-w-0 flex-col gap-4">
      <ProjectsPageHeader
        title="Integrations"
        description="Integration clients call the Projects API with scoped credentials. Secrets are shown once when a client is created and never again."
        actions={
          <div className="flex items-center gap-2">
            <Link
              href={'/settings/integrations/github'}
              className={buttonVariants()}
            >
              GitHub App
            </Link>
            <Link
              href={'/settings/integrations/new'}
              className={buttonVariants()}
            >
              New client
            </Link>
          </div>
        }
      />
      {result.error ? (
        <Callout
          tone="negative"
          role="alert"
          label="Integration clients could not be loaded"
        >
          {result.error.message}
        </Callout>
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
