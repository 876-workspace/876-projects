import Link from 'next/link'

import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { toUiIntegrationClient } from '@/lib/integration-mappers'
import { integration } from '@/lib/clients/integration'
import { Callout } from '@/design-system/data/callout'
import { newAction } from '@/design-system/adaptive/actions/projects-common-actions'
import { PageTitle } from '@/design-system/layout/page'
import { PageHeader } from '@/design-system/adaptive/page-header/page-header'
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
      <PageHeader.Root>
        <PageHeader.Title>
          <PageTitle>Integrations</PageTitle>
          <p className="sr-only">Integration clients call the Projects API with scoped credentials. Secrets are shown once when a client is created and never again.</p>
        </PageHeader.Title>
        <PageHeader.Actions actions={[newAction('settings.integrations', "/settings/integrations/new", "New client")]} />
        <PageHeader.Controls>
          {
          <Link
            href="/settings/integrations/github"
            className={buttonVariants({ variant: 'outline', size: 'sm' })}
          >
            GitHub App
          </Link>
        }
        </PageHeader.Controls>
      </PageHeader.Root>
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
