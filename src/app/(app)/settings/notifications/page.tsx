import { requireAppAccess } from '@/lib/auth/require-projects-context'
import { NotificationPreferences } from '@/features/collaboration/components/notification-preferences'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsCard } from '@/design-system/primitives/projects-card'

export const metadata = { title: 'Notification preferences' }

export default async function NotificationPreferencesPage() {
  await requireAppAccess({ module: 'projects', permission: 'projects.view' })

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <ProjectsPageHeader
        title="Notification preferences"
        description="Choose which notifications reach your Inbox. These apply only to you."
      />
      <ProjectsCard className="max-w-3xl">
        <NotificationPreferences />
      </ProjectsCard>
    </div>
  )
}
