import {
  requireAppPermission,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { Callout } from '@/design-system/data/callout'
import {
  PageDescription,
  PageHeader,
  PageTitle,
} from '@/design-system/layout/page'
import { AnnouncementsManager } from './_components/announcements-manager'

export const metadata = { title: 'Workspace announcements' }

export default async function AnnouncementsSettingsPage() {
  await requireAppPermission('settings.edit')
  const { orgId } = await requireProjectsContext()
  const result = await projects.workspaceAnnouncements.list(orgId)
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <PageHeader>
        <PageTitle>Workspace announcements</PageTitle>
        <PageDescription>
          Show a short message to members inside Projects.
        </PageDescription>
      </PageHeader>
      {result.error ? (
        <Callout
          tone="negative"
          role="alert"
          label="Announcements could not be loaded"
        >
          {result.error.message}
        </Callout>
      ) : (
        <AnnouncementsManager
          initial={result.data ?? []}
          checkedAt={Math.floor(Date.now() / 1000)}
        />
      )}
    </div>
  )
}
