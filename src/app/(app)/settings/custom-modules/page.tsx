import { toUiModule } from '@/lib/custom-modules/record-form-helpers'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { Callout } from '@/design-system/data/callout'
import { newAction } from '@/design-system/adaptive/actions/projects-common-actions'
import { PageTitle } from '@/design-system/layout/page'
import { PageHeader } from '@/design-system/adaptive/page-header/page-header'

import { ProjectsCustomModuleList } from './_components/custom-module-list.js'

export const metadata = { title: 'Custom modules' }

export default async function CustomModulesPage() {
  await requireAppAccess({
    module: 'custom-data',
    permission: 'settings.view',
  })
  const { orgId } = await requireProjectsContext()
  const result = await projects.customModules.listModules(orgId)

  const modules = result.data?.data ?? []
  const counts = await Promise.all(
    modules.map(async (module) => {
      const [fields, records] = await Promise.all([
        projects.customModules.listFields(orgId, module.id),
        projects.customModules.listRecords(orgId, module.id, { limit: 1 }),
      ])
      return {
        fieldCount: fields.data?.data.length ?? 0,
        recordCount:
          records.data?.total_count ?? records.data?.data.length ?? 0,
      }
    })
  )

  return (
    <div className="flex min-w-0 flex-col">
      <PageHeader.Root>
        <PageHeader.Title>
          <PageTitle>Custom modules</PageTitle>
          <p className="sr-only">Define your own record types — risks, decisions, vendors — with fields, statuses, and layouts.</p>
        </PageHeader.Title>
        <PageHeader.Actions actions={[newAction('settings.custom-modules', "/settings/custom-modules/new", "New module")]} />
      </PageHeader.Root>
      <div className="flex min-w-0 flex-col gap-4">
        {result.error ? (
          <Callout
            tone="negative"
            role="alert"
            label="Custom modules could not be loaded"
          >
            {result.error.message}
          </Callout>
        ) : null}
        <ProjectsCustomModuleList
          modules={modules.map((module, index) =>
            toUiModule(module, counts[index] ?? { fieldCount: 0, recordCount: 0 })
          )}
          hrefBase="/settings/custom-modules"
        />
      </div>
    </div>
  )
}
