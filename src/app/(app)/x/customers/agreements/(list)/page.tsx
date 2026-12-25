import type { Metadata } from 'next'

import { AgreementsList } from '@/features/lists/agreements-list'
import { serveListRows } from '@/features/lists/load-list'
import { canAccess } from '@/lib/auth/access-context'
import { requireAppAccess } from '@/lib/auth/require-projects-context'

export const metadata: Metadata = { title: 'Agreements' }

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

export default async function AgreementsPage({ searchParams }: Props) {
  const access = await requireAppAccess({
    module: 'customers',
    permission: 'projects.view',
  })
  const served = await serveListRows('projects.agreements', await searchParams)
  return (
    <AgreementsList
      served={served}
      canEdit={canAccess(access, 'projects.edit')}
    />
  )
}
