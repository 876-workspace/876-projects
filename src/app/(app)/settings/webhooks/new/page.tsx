import Link from 'next/link'

import { requireAppAccess } from '@/lib/auth/require-projects-context'
import { WEBHOOK_EVENT_OPTIONS } from '@/lib/integration-mappers'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'

import { WebhookCreateForm } from './_components/webhook-create-form.js'

export const metadata = { title: 'New webhook endpoint' }

export default async function NewWebhookEndpointPage() {
  await requireAppAccess({ module: 'projects', permission: 'projects.edit' })

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <p className="projects-eyebrow">
        <Link href="/settings/webhooks" className="hover:text-fg">
          Webhooks
        </Link>
      </p>
      <ProjectsPageHeader
        title="New endpoint"
        description="Endpoints must use https. Pick the events to deliver and whether the endpoint starts enabled."
      />
      <div className="max-w-3xl">
        <WebhookCreateForm eventOptions={[...WEBHOOK_EVENT_OPTIONS]} />
      </div>
    </div>
  )
}
