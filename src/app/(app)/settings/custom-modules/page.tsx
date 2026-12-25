import { toUiModule } from '@/lib/custom-modules/record-form-helpers'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'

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
      <ProjectsCustomModuleList
        modules={modules.map((module, index) =>
          toUiModule(module, counts[index] ?? { fieldCount: 0, recordCount: 0 })
        )}
        hrefBase="/settings/custom-modules"
        error={result.error}
      />
    </div>
  )
}
