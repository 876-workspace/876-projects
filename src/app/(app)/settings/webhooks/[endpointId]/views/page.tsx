import type { Metadata } from 'next'

import { ListViewScope } from '@/features/lists/list-context'
import { ManageListViews } from '@/features/lists/list-section'
import { loadList } from '@/features/lists/load-list'
import { requireAppAccess } from '@/lib/auth/require-projects-context'

export const metadata: Metadata = { title: 'Delivery views' }

type Props = { params: Promise<{ endpointId: string }> }

export default async function WebhookDeliveryViewsPage({ params }: Props) {
  await requireAppAccess({
    module: 'integrations',
    permission: 'projects.view',
  })
  const { endpointId } = await params
  const id = decodeURIComponent(endpointId)
  const setup = await loadList('projects.webhook-deliveries', { endpoint: id })
  return (
    <ListViewScope
      {...setup}
      basePath={`/settings/webhooks/${encodeURIComponent(id)}`}
    >
      <ManageListViews />
    </ListViewScope>
  )
}
