import { createElement } from 'react'
import Link from 'next/link'
import { notFound } from 'next/navigation'

import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { toUiWebhookDelivery } from '@/lib/integration-mappers'
import { integration } from '@/lib/clients/integration'
import { RecordDetail } from '@/design-system/adaptive/record-detail/record-detail'
import { Globe, Pencil } from '@/components/ui/icons'
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/design-system/data/card'
import { PageBack } from '@/design-system/layout/page'
import { Badge } from '@/design-system/primitives/badge'
import { IconTile } from '@/design-system/primitives/icon-tile'

import { ProjectsWebhookDeliveryTable } from './_components/webhook-delivery-table.js'
import { WebhookDeliveryManager } from './_components/webhook-delivery-manager.js'
import { Callout } from '@/design-system/data/callout'

export const metadata = { title: 'Webhook endpoint' }

type Props = { params: Promise<{ endpointId: string }> }

/** Built once at module scope: action icons travel through the phone registry. */
const EDIT_ICON = createElement(Pencil, { 'aria-hidden': true })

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
        <PageBack href="/settings/webhooks" label="Webhooks" />
        <p className="text-fg-muted text-caption font-medium max-md:hidden">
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
      <PageBack href="/settings/webhooks" label="Webhooks" />
      <>
        <RecordDetail.Header
          media={
            <IconTile tone="violet" variant="solid" size="xl">
              <Globe aria-hidden="true" />
            </IconTile>
          }
          title={endpoint.data.url}
          meta={[
            <Link
              key="parent"
              href="/settings/webhooks"
              className="hover:text-fg"
            >
              Webhooks
            </Link>,
            endpoint.data.consecutiveFailures > 0 ? (
              <Badge key="status" tone="negative">
                {`${endpoint.data.consecutiveFailures} failures`}
              </Badge>
            ) : !endpoint.data.enabled ? (
              <Badge key="status" tone="neutral">
                Disabled
              </Badge>
            ) : undefined,
            endpoint.data.enabled ? 'Enabled' : 'Disabled',
            endpoint.data.eventTypes.length === 1
              ? '1 event'
              : `${endpoint.data.eventTypes.length} events`,
            `${endpoint.data.consecutiveFailures} consecutive failures`,
          ]}
          actions={[
            {
              id: 'webhook.edit',
              kind: 'link',
              href: `/settings/webhooks/${encodeURIComponent(endpoint.data.id)}/edit`,
              label: 'Edit',
              icon: EDIT_ICON,
              placement: 'primary',
            },
          ]}
        />
      </>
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
          <Card>
            <CardHeader>
              <CardTitle>Deliveries</CardTitle>
            </CardHeader>
            <CardContent className="px-0">
              <ProjectsWebhookDeliveryTable deliveries={rows} />
            </CardContent>
            <CardFooter className="text-fg-muted text-caption border-t">
              {`${rows.length} deliveries in this view`}
            </CardFooter>
          </Card>
        )}
        <WebhookDeliveryManager deliveries={rows} />
      </div>
    </div>
  )
}
