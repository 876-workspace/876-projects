import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { serviceNotificationToUi } from '@/lib/notification-mappers'
import { projects } from '@/lib/clients/projects'
import { Callout } from '@/design-system/data/callout'
import { PageHeader } from '@/design-system/adaptive/page-header/page-header'
import { Page, PageTitle } from '@/design-system/layout/page'

import { NotificationsManager } from './_components/notifications-manager.js'

export const metadata = { title: 'Notifications' }

const SUBJECT_HREFS: Record<string, string> = {
  'work-item': '/issues',
  goal: '/goals',
  project: '/projects',
  event: '/calendar/events',
}

export default async function NotificationsPage() {
  await requireAppAccess({ module: 'projects', permission: 'projects.view' })
  const { orgId, userId } = await requireProjectsContext()
  const result = await projects.notifications.list(orgId, userId)

  return (
    <Page>
      <PageHeader.Root>
        <PageHeader.Title>
          <PageTitle>Notifications</PageTitle>
        </PageHeader.Title>
      </PageHeader.Root>
      {result.error ? (
        <Callout
          tone="negative"
          role="alert"
          label="Notifications could not be loaded"
        >
          {result.error.message}
        </Callout>
      ) : (
        <NotificationsManager
          initial={(result.data?.data ?? []).map(serviceNotificationToUi)}
          hrefFor={SUBJECT_HREFS}
        />
      )}
    </Page>
  )
}
