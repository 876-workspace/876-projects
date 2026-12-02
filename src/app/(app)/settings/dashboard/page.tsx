import {
  requireAppPermission,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import {
  PageDescription,
  PageHeader,
  PageTitle,
} from '@/design-system/layout/page'

import { DashboardWidgetsManager } from './_components/dashboard-widgets-manager.js'
import { Callout } from '@/design-system/data/callout'

export const metadata = { title: 'Dashboard' }

export default async function DashboardSettingsPage() {
  await requireAppPermission('settings.edit')
  const { orgId, userId } = await requireProjectsContext()
  const [modules, widgets] = await Promise.all([
    projects.customModules.listModules(orgId),
    projects.customModules.listWidgets(orgId, {}),
  ])

  const loadError = modules.error ?? widgets.error

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <PageHeader>
        <PageTitle>Dashboard</PageTitle>
        <PageDescription>
          Add, remove, and reorder the custom-module widgets shown on the home
          dashboard.
        </PageDescription>
      </PageHeader>
      {loadError ? (
        <Callout
          tone="negative"
          role="alert"
          label="Dashboard settings could not be loaded"
        >
          {loadError.message}
        </Callout>
      ) : null}
      <DashboardWidgetsManager
        modules={modules.data?.data ?? []}
        initial={widgets.data?.data ?? []}
        userId={userId}
      />
    </div>
  )
}
