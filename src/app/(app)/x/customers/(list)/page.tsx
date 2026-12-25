import type { Metadata } from 'next'

import { CustomersList } from '@/features/lists/customers-list'
import { serveListRows } from '@/features/lists/load-list'
import { requireAppAccess } from '@/lib/auth/require-projects-context'

export const metadata: Metadata = { title: 'Customers' }

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

export default async function CustomersPage({ searchParams }: Props) {
  await requireAppAccess({
    module: 'customers',
    permission: 'projects.view',
  })
  const served = await serveListRows('projects.customers', await searchParams)
  return <CustomersList served={served} />
}
