import { resolveAccessContext } from '@/lib/auth/access-context'
import {
  requireAppPermission,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import {
  PageDescription,
  PageHeader,
  PageTitle,
} from '@/design-system/layout/page'
import { resolveSettingsNav } from './_lib/resolve-settings-nav.js'
import { SettingsDirectory } from './_components/settings-directory.js'

export const metadata = { title: 'Settings' }

export default async function SettingsPage() {
  const access = await requireAppPermission('settings.view')
  const { orgId } = await requireProjectsContext()
  const result = await resolveAccessContext(access.subject.userId, orgId)
  const groups =
    result.status === 'ok' ? resolveSettingsNav(result.context) : []

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <PageHeader>
        <PageTitle>Settings</PageTitle>
        <PageDescription>Workspace configuration for Projects.</PageDescription>
      </PageHeader>
      <SettingsDirectory groups={groups} />
    </div>
  )
}
