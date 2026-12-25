import type { Metadata } from 'next'

import { EngagementsList } from '@/features/lists/engagements-list'
import { serveListRows } from '@/features/lists/load-list'
import { canAccess } from '@/lib/auth/access-context'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'

export const metadata: Metadata = { title: 'Engagements' }

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

export default async function EngagementsPage({ searchParams }: Props) {
  const access = await requireAppAccess({
    module: 'customers',
    permission: 'projects.view',
  })
  const { userId } = await requireProjectsContext()
  const served = await serveListRows('projects.engagements', await searchParams)
  return (
    <EngagementsList
      served={served}
      canEdit={canAccess(access, 'projects.edit')}
      userId={userId}
    />
  )
}
