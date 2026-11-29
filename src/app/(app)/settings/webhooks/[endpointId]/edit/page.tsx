import Link from 'next/link'
import { notFound } from 'next/navigation'

import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { WEBHOOK_EVENT_OPTIONS } from '@/lib/integration-mappers'
import { integration } from '@/lib/clients/integration'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

import { WebhookEditForm } from './_components/webhook-edit-form.js'

export const metadata = { title: 'Edit webhook endpoint' }

type Props = { params: Promise<{ endpointId: string }> }

export default async function EditWebhookEndpointPage({ params }: Props) {
  await requireAppAccess({ module: 'projects', permission: 'projects.edit' })
  await requireProjectsContext()
  const { endpointId } = await params
  const decodedId = decodeURIComponent(endpointId)
  const result = await integration.retrieveWebhookEndpoint(decodedId)

  if (result.error?.code === 'projects/webhook-endpoint-not-found') notFound()
  if (result.error || !result.data)
    return (
      <div className="flex min-w-0 flex-col gap-4">
        <p className="projects-eyebrow">
          <Link
            href={`/settings/webhooks/${encodeURIComponent(decodedId)}`}
            className="hover:text-fg"
          >
            Endpoint
          </Link>
        </p>
        <ProjectsNotice
          title="The endpoint could not be loaded"
          description={
            result.error?.message ?? 'The endpoint could not be loaded.'
          }
        />
      </div>
    )

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <p className="projects-eyebrow">
        <Link
          href={`/settings/webhooks/${encodeURIComponent(result.data.id)}`}
          className="hover:text-fg"
        >
          Endpoint
        </Link>
      </p>
      <ProjectsPageHeader title="Edit endpoint" description={result.data.url} />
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
