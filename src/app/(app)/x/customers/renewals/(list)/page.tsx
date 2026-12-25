import type { Metadata } from 'next'

import { RenewalsList } from '@/features/lists/renewals-list'
import { serveListRows } from '@/features/lists/load-list'
import { requireAppAccess } from '@/lib/auth/require-projects-context'

export const metadata: Metadata = { title: 'Renewals' }

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

export default async function RenewalsPage({ searchParams }: Props) {
  await requireAppAccess({
    module: 'customers',
    permission: 'projects.view',
  })
  const served = await serveListRows('projects.renewals', await searchParams)
  return <RenewalsList served={served} />
}
