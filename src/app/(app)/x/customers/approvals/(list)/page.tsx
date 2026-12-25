import type { Metadata } from 'next'

import { ApprovalsList } from '@/features/lists/approvals-list'
import { serveListRows } from '@/features/lists/load-list'
import { canAccess } from '@/lib/auth/access-context'
import { requireAppAccess } from '@/lib/auth/require-projects-context'

export const metadata: Metadata = { title: 'Approvals' }

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

export default async function ApprovalsPage({ searchParams }: Props) {
  const access = await requireAppAccess({
    module: 'customers',
    permission: 'projects.view',
  })
  const served = await serveListRows('projects.approvals', await searchParams)
  return (
    <ApprovalsList
      served={served}
      canEdit={canAccess(access, 'projects.edit')}
    />
  )
}
