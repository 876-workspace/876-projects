import { toUiModule } from '@/lib/custom-modules/record-form-helpers'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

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
    <div className="flex min-w-0 flex-col gap-4">
      <ProjectsPageHeader
        title="Custom modules"
        description="Define your own record types — risks, decisions, vendors — with fields, statuses, and layouts."
        actions={
          <ProjectsButton href="/settings/custom-modules/new">
            New module
          </ProjectsButton>
        }
      />
      {result.error ? (
        <ProjectsNotice
          title="Custom modules could not be loaded"
          description={result.error.message}
        />
      ) : null}
      <ProjectsCustomModuleList
        modules={modules.map((module, index) =>
          toUiModule(module, counts[index] ?? { fieldCount: 0, recordCount: 0 })
        )}
        hrefBase="/settings/custom-modules"
      />
    </div>
  )
}
