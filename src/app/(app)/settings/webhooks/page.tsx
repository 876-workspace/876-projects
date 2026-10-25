import Link from 'next/link'

import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { toUiWebhookEndpoint } from '@/lib/integration-mappers'
import { integration } from '@/lib/clients/integration'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsTableCard } from '@/design-system/data/projects-table-card'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

import { ProjectsWebhookEndpointList } from './_components/webhook-endpoint-list.js'

export const metadata = { title: 'Webhooks' }

export default async function WebhooksPage() {
  await requireAppAccess({ module: 'projects', permission: 'projects.view' })
  await requireProjectsContext()
  const result = await integration.listWebhookEndpoints()

  const endpoints = (result.data?.data ?? []).map(toUiWebhookEndpoint)

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <ProjectsPageHeader
        title="Webhooks"
        description="Signed https endpoints that receive project events. Rotate a secret when it may have leaked — the new value is shown once."
        actions={
          <ProjectsButton href="/settings/webhooks/new">
            New endpoint
          </ProjectsButton>
        }
      />
      {result.error ? (
        <ProjectsNotice
          title="Webhook endpoints could not be loaded"
          description={result.error.message}
        />
      ) : null}
      <div className="flex min-w-0 flex-col gap-4">
        <ProjectsTableCard
          title="Webhook endpoints"
          footer={`${endpoints.length} endpoints in this view`}
        >
          <ProjectsWebhookEndpointList endpoints={endpoints} />
        </ProjectsTableCard>
        {endpoints.length > 0 ? (
          <ul className="flex flex-col gap-2">
            {endpoints.map((endpoint) => (
              <li key={endpoint.id}>
                <Link
                  href={`/settings/webhooks/${encodeURIComponent(endpoint.id)}`}
                  className="focus-visible:outline-info text-caption rounded-sm font-medium break-all underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2"
                >
                  {endpoint.url}
                </Link>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </div>
  )
}
