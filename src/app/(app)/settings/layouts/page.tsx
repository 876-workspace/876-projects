import { LayoutsSettings } from '@/features/projects/components/layouts-settings'
import {
  requireAppPermission,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'

export const metadata = { title: 'Layouts' }

export default async function LayoutsPage() {
  await requireAppPermission('settings.edit')
  const { orgId } = await requireProjectsContext()
  const [layouts, types] = await Promise.all([
    projects.layouts.list(orgId),
    projects.workItemTypes.list(orgId),
  ])

  const typeNames: Record<string, string> = {}
  for (const type of types.data?.data ?? []) typeNames[type.id] = type.name

  return (
    <div className="flex min-w-0 flex-col">
      <LayoutsSettings
        layouts={layouts.data?.data ?? []}
        typeNames={typeNames}
        error={layouts.error ?? types.error}
      />
    </div>
  )
}
