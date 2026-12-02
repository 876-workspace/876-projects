import Link from 'next/link'
import { notFound } from 'next/navigation'

import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { WEBHOOK_EVENT_OPTIONS } from '@/lib/integration-mappers'
import { integration } from '@/lib/clients/integration'
import {
  PageBack,
  PageDescription,
  PageHeader,
  PageTitle,
} from '@/design-system/layout/page'

import { WebhookEditForm } from './_components/webhook-edit-form.js'
import { Callout } from '@/design-system/data/callout'

export const metadata = { title: 'Edit webhook endpoint' }

type Props = { params: Promise<{ endpointId: string }> }

export default async function EditWebhookEndpointPage({ params }: Props) {
  await requireAppAccess({ module: 'projects', permission: 'projects.edit' })
  await requireProjectsContext()
  const { endpointId } = await params
  const decodedId = decodeURIComponent(endpointId)
  const result = await integration.retrieveWebhookEndpoint(decodedId)

  const endpointHref = `/settings/webhooks/${encodeURIComponent(decodedId)}`
  if (result.error?.code === 'projects/webhook-endpoint-not-found') notFound()
  if (result.error || !result.data)
    return (
      <div className="flex min-w-0 flex-col gap-4">
        <PageBack href={endpointHref} label="Endpoint" />
        <p className="text-fg-muted text-caption font-medium max-md:hidden">
          <Link href={endpointHref} className="hover:text-fg">
            Endpoint
          </Link>
        </p>
        <Callout
          tone="negative"
          role="alert"
          label="The endpoint could not be loaded"
        >
          {result.error?.message ?? 'The endpoint could not be loaded.'}
        </Callout>
      </div>
    )

  const detailHref = `/settings/webhooks/${encodeURIComponent(result.data.id)}`
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <PageBack href={detailHref} label="Endpoint" />
      <p className="text-fg-muted text-caption font-medium max-md:hidden">
        <Link href={detailHref} className="hover:text-fg">
          Endpoint
        </Link>
      </p>
      <PageHeader>
        <PageTitle>Edit endpoint</PageTitle>
        <PageDescription>{result.data.url}</PageDescription>
      </PageHeader>
      <div className="max-w-3xl">
        <WebhookEditForm
          endpointId={result.data.id}
          initialUrl={result.data.url}
          initialEventTypes={result.data.eventTypes}
          initialEnabled={result.data.enabled}
          eventOptions={[...WEBHOOK_EVENT_OPTIONS]}
        />
      </div>
    </div>
  )
}
