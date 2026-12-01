import Link from 'next/link'
import { notFound } from 'next/navigation'

import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { toUiWebhookDelivery } from '@/lib/integration-mappers'
import { integration } from '@/lib/clients/integration'
import { DetailHero } from '@/components/patterns/detail/detail-hero'
import { Globe } from '@/components/ui/icons'
import { IconTile } from '@/design-system/primitives/icon-tile'
import { ProjectsTableCard } from '@/design-system/data/projects-table-card'
import { StatusChip } from '@/design-system/data/status-dot'

import { ProjectsWebhookDeliveryTable } from './_components/webhook-delivery-table.js'
import { WebhookDeliveryManager } from './_components/webhook-delivery-manager.js'
import { Callout } from '@/design-system/data/callout'
import { buttonVariants } from '@/design-system/primitives/button'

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
        <Callout
          tone="negative"
          role="alert"
          label="The endpoint could not be loaded"
        >
          {endpoint.error?.message ?? 'The endpoint could not be loaded.'}
        </Callout>
      </div>
    )

  const rows = (deliveries.data?.data ?? []).map(toUiWebhookDelivery)

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <DetailHero
        responsive
        iconDesktop="hide"
        icon={
          <IconTile tone="violet" variant="solid" size="xl">
            <Globe aria-hidden="true" />
          </IconTile>
        }
        eyebrow={
          <Link href="/settings/webhooks" className="hover:text-fg">
            Webhooks
          </Link>
        }
        title={endpoint.data.url}
        status={
          endpoint.data.consecutiveFailures > 0 ? (
            <StatusChip tone="negative">
              {`${endpoint.data.consecutiveFailures} failures`}
            </StatusChip>
          ) : !endpoint.data.enabled ? (
            <StatusChip tone="neutral">Disabled</StatusChip>
          ) : undefined
        }
        facts={[
          endpoint.data.enabled ? 'Enabled' : 'Disabled',
          endpoint.data.eventTypes.length === 1
            ? '1 event'
            : `${endpoint.data.eventTypes.length} events`,
          `${endpoint.data.consecutiveFailures} consecutive failures`,
        ]}
        actions={
          <Link
            href={`/settings/webhooks/${encodeURIComponent(endpoint.data.id)}/edit`}
            className={buttonVariants({ variant: 'secondary', size: 'sm' })}
          >
            Edit
          </Link>
        }
      />
      <div className="flex min-w-0 flex-col gap-6">
        {deliveries.error ? (
          <Callout
            tone="negative"
            role="alert"
            label="Deliveries could not be loaded"
          >
            {deliveries.error.message}
          </Callout>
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
