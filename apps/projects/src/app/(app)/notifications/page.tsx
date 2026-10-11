import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { serviceNotificationToUi } from '@/lib/notification-mappers'
import { projects } from '@/lib/clients/projects'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

import { NotificationsManager } from './_components/notifications-manager'

export const metadata = { title: 'Notifications' }

const SUBJECT_HREFS: Record<string, string> = {
  'work-item': '/issues',
  phase: '/phases',
  project: '/projects',
  event: '/calendar/events',
}

export default async function NotificationsPage() {
  await requireAppAccess({ module: 'projects', permission: 'projects.view' })
  const { orgId, userId } = await requireProjectsContext()
  const result = await projects.notifications.list(orgId, userId)

  return (
    <div className="projects-page mx-auto w-full max-w-3xl">
      <ProjectsPageHeader title="Notifications" />
      {result.error ? (
        <ProjectsNotice
          title="Notifications could not be loaded"
          description={result.error.message}
        />
      ) : (
        <NotificationsManager
          initial={(result.data?.data ?? []).map(serviceNotificationToUi)}
          hrefFor={SUBJECT_HREFS}
        />
      )}
    </div>
  )
}
