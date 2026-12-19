import { LayoutsSettings } from '@/features/projects/components/layouts-settings'
import {
  requireAppPermission,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { Callout } from '@/design-system/data/callout'
import { PageTitle } from '@/design-system/layout/page'
import { PageHeader } from '@/design-system/adaptive/page-header/page-header'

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

  const loadError = layouts.error ?? types.error

  return (
    <div className="flex min-w-0 flex-col">
      <PageHeader.Root>
        <PageHeader.Title>
          <PageTitle>Layouts</PageTitle>
          <p className="sr-only">Which fields each form shows.</p>
        </PageHeader.Title>
      </PageHeader.Root>
      <div className="flex min-w-0 flex-col gap-4">
        {loadError ? (
          <Callout
            tone="negative"
            role="alert"
            label="Layouts could not be loaded"
          >
            {loadError.message}
          </Callout>
        ) : null}
        <LayoutsSettings
          layouts={layouts.data?.data ?? []}
          typeNames={typeNames}
        />
      </div>
    </div>
  )
}
