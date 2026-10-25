import Link from 'next/link'
import { notFound } from 'next/navigation'

import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { toUiWebhookDelivery } from '@/lib/integration-mappers'
import { integration } from '@/lib/clients/integration'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsTableCard } from '@/design-system/data/projects-table-card'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

import { ProjectsWebhookDeliveryTable } from './_components/webhook-delivery-table.js'
import { WebhookDeliveryManager } from './_components/webhook-delivery-manager.js'

export const metadata = { title: 'Webhook endpoint' }

type Props = { params: Promise<{ endpointId: string }> }

export default async function WebhookEndpointPage({ params }: Props) {
  await requireAppAccess({ module: 'projects', permission: 'projects.view' })
  await requireProjectsContext()
  const { endpointId } = await params
  const decodedId = decodeURIComponent(endpointId)

  const [endpoint, deliveries] = await Promise.all([
    integration.retrieveWebhookEndpoint(decodedId),
    integration.listWebhookDeliveries({ endpointId: decodedId, limit: 25 }),
  ])

  if (endpoint.error?.code === 'projects/webhook-endpoint-not-found') notFound()
  if (endpoint.error || !endpoint.data)
    return (
      <div className="flex min-w-0 flex-col gap-4">
        <p className="projects-eyebrow">
          <Link href="/settings/webhooks" className="hover:text-fg">
            Webhooks
          </Link>
        </p>
        <ProjectsNotice
          title="The endpoint could not be loaded"
          description={
            endpoint.error?.message ?? 'The endpoint could not be loaded.'
          }
        />
      </div>
    )

  const rows = (deliveries.data?.data ?? []).map(toUiWebhookDelivery)

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <p className="projects-eyebrow">
        <Link href="/settings/webhooks" className="hover:text-fg">
          Webhooks
        </Link>
      </p>
      <ProjectsPageHeader
        title={endpoint.data.url}
        description={`${endpoint.data.enabled ? 'Enabled' : 'Disabled'} · ${
          endpoint.data.eventTypes.length === 1
            ? '1 event'
            : `${endpoint.data.eventTypes.length} events`
        } · ${endpoint.data.consecutiveFailures} consecutive failures`}
        actions={
          <ProjectsButton
            variant="secondary"
            size="sm"
            href={`/settings/webhooks/${encodeURIComponent(endpoint.data.id)}/edit`}
          >
            Edit
          </ProjectsButton>
        }
      />
      <div className="flex min-w-0 flex-col gap-6">
        {deliveries.error ? (
          <ProjectsNotice
            title="Deliveries could not be loaded"
            description={deliveries.error.message}
          />
        ) : (
          <ProjectsTableCard
            title="Deliveries"
            footer={`${rows.length} deliveries in this view`}
          >
            <ProjectsWebhookDeliveryTable deliveries={rows} />
          </ProjectsTableCard>
        )}
        <WebhookDeliveryManager deliveries={rows} />
      </div>
    </div>
  )
}
