import Link from 'next/link'

import { requireAppAccess } from '@/lib/auth/require-projects-context'
import { WEBHOOK_EVENT_OPTIONS } from '@/lib/integration-mappers'
import {
  PageBack,
  PageDescription,
  PageHeader,
  PageTitle,
} from '@/design-system/layout/page'

import { WebhookCreateForm } from './_components/webhook-create-form.js'

export const metadata = { title: 'New webhook endpoint' }

export default async function NewWebhookEndpointPage() {
  await requireAppAccess({ module: 'projects', permission: 'projects.edit' })

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <PageBack href="/settings/webhooks" label="Webhooks" />
      <p className="text-fg-muted text-caption font-medium max-md:hidden">
        <Link href="/settings/webhooks" className="hover:text-fg">
          Webhooks
        </Link>
      </p>
      <PageHeader>
        <PageTitle>New endpoint</PageTitle>
        <PageDescription>
          Endpoints must use https. Pick the events to deliver and whether the
          endpoint starts enabled.
        </PageDescription>
      </PageHeader>
      <div className="max-w-3xl">
        <WebhookCreateForm eventOptions={[...WEBHOOK_EVENT_OPTIONS]} />
      </div>
    </div>
  )
}
