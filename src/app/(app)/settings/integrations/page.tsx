import Link from 'next/link'

import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { toUiIntegrationClient } from '@/lib/integration-mappers'
import { integration } from '@/lib/clients/integration'
import { Callout } from '@/design-system/data/callout'
import { ResourceToolbar } from '@/design-system/data/resource-toolbar'
import { buttonVariants } from '@/design-system/primitives/button'

import { ProjectsIntegrationClientList } from './_components/integration-client-list.js'
import { IntegrationClientsManager } from './_components/integration-clients-manager.js'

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
      <ResourceToolbar
        title="Integrations"
        description="Integration clients call the Projects API with scoped credentials. Secrets are shown once when a client is created and never again."
        controls={
          <Link
            href="/settings/integrations/github"
            className={buttonVariants({ variant: 'outline', size: 'sm' })}
          >
            GitHub App
          </Link>
        }
        primaryLabel="New client"
        primaryHref="/settings/integrations/new"
      />
      <div className="flex min-w-0 flex-col gap-6">
        {result.error ? (
          <Callout
            tone="negative"
            role="alert"
            label="Integration clients could not be loaded"
          >
            {result.error.message}
          </Callout>
        ) : null}
        <ProjectsIntegrationClientList
          clients={clients}
          revokeActionBase="/api/integration-clients"
        />
        <IntegrationClientsManager clients={clients} />
      </div>
    </div>
  )
}
