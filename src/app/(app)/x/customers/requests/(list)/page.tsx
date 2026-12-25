import type { Metadata } from 'next'

import { ClientRequestsList } from '@/features/lists/client-requests-list'
import { serveListRows } from '@/features/lists/load-list'
import { canAccess } from '@/lib/auth/access-context'
import { requireAppAccess } from '@/lib/auth/require-projects-context'

export const metadata: Metadata = { title: 'Client requests' }

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

export default async function ClientRequestsPage({ searchParams }: Props) {
  const access = await requireAppAccess({
    module: 'customers',
    permission: 'projects.view',
  })
  const served = await serveListRows(
    'projects.client-requests',
    await searchParams
  )
  return (
    <ClientRequestsList
      served={served}
      canEdit={canAccess(access, 'projects.edit')}
    />
  )
}
