import { requireAppAccess } from '@/lib/auth/require-projects-context'
import { NotificationPreferences } from '@/features/collaboration/components/notification-preferences'
import {
  PageDescription,
  PageHeader,
  PageTitle,
} from '@/design-system/layout/page'
import { Card, CardContent } from '@/design-system/data/card'

export const metadata = { title: 'Notification preferences' }

export default async function NotificationPreferencesPage() {
  await requireAppAccess({ module: 'projects', permission: 'projects.view' })

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <PageHeader>
        <PageTitle>Notification preferences</PageTitle>
        <PageDescription>
          Choose which notifications reach your Inbox. These apply only to you.
        </PageDescription>
      </PageHeader>
      <Card className="max-w-3xl">
        <CardContent>
          <NotificationPreferences />
        </CardContent>
      </Card>
    </div>
  )
}
