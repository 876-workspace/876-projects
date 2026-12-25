import type { Metadata } from 'next'

import { Page } from '@/design-system/layout/page'
import { NotificationsList } from '@/features/lists/notifications-list'
import { serveListRows } from '@/features/lists/load-list'
import { requireAppAccess } from '@/lib/auth/require-projects-context'

export const metadata: Metadata = { title: 'Notifications' }

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

export default async function NotificationsPage({ searchParams }: Props) {
  await requireAppAccess({
    module: 'projects',
    permission: 'projects.view',
  })
  const served = await serveListRows(
    'projects.notifications',
    await searchParams
  )
  return (
    <Page className="min-h-full gap-3 md:gap-4">
      <NotificationsList served={served} />
    </Page>
  )
}
