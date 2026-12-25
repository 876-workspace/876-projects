import type { Metadata } from 'next'

import { Page } from '@/design-system/layout/page'
import { CapturesList } from '@/features/lists/captures-list'
import { serveListRows } from '@/features/lists/load-list'
import { canAccess } from '@/lib/auth/access-context'
import { requireAppAccess } from '@/lib/auth/require-projects-context'

export const metadata: Metadata = { title: 'Inbox' }

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

export default async function InboxPage({ searchParams }: Props) {
  const access = await requireAppAccess({
    module: 'issues',
    permission: 'issues.view',
  })
  const served = await serveListRows('projects.captures', await searchParams)
  return (
    <Page className="min-h-full gap-3 md:gap-4">
      <CapturesList
        served={served}
        canEdit={canAccess(access, 'projects.edit')}
      />
    </Page>
  )
}
