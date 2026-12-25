import type { Metadata } from 'next'

import { CustomerDocumentsList } from '@/features/lists/customer-documents-list'
import { serveListRows } from '@/features/lists/load-list'
import { canAccess } from '@/lib/auth/access-context'
import { requireAppAccess } from '@/lib/auth/require-projects-context'

export const metadata: Metadata = { title: 'Customer documents' }

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

export default async function CustomerDocumentsPage({ searchParams }: Props) {
  const access = await requireAppAccess({
    module: 'customers',
    permission: 'projects.view',
  })
  const served = await serveListRows(
    'projects.customer-documents',
    await searchParams
  )
  return (
    <CustomerDocumentsList
      served={served}
      canEdit={canAccess(access, 'projects.edit')}
    />
  )
}
