import { Suspense } from 'react'
import { PROJECTS_MODULE_CATALOG } from '@876/projects/settings-catalog'
import { can } from '@876/projects/shared/core/access/index'
import {
  requireAppPermission,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { PageHeader, PageTitle } from '@/design-system/layout/page'
import type { AccessContext } from '@876/projects/shared/core/access/index'
import {
  resolveModuleRowStatus,
  type ModuleRowStatus,
} from './_lib/module-row-status.js'
import { Callout } from '@/design-system/data/callout'
import { Button } from '@/design-system/primitives/button'

export const metadata = { title: 'Modules' }

const ROW_LABEL: Record<ModuleRowStatus['status'], string> = {
  'not-in-plan': 'Not in plan',
  enabled: 'Enabled',
  disabled: 'Disabled',
}

async function ModuleList({ access }: { access: AccessContext }) {
  const { orgId } = await requireProjectsContext()
  const result = await projects.modules.list(orgId)
  if (result.error)
    return (
      <Callout tone="negative" role="alert" label="Modules could not be loaded">
        {result.error.message}
      </Callout>
    )
  return (
    <ul className="divide-line divide-y">
      {PROJECTS_MODULE_CATALOG.map((module) => {
        const state = result.data.data.find((row) => row.module === module.key)
        const row = resolveModuleRowStatus({
          optional: module.optional,
          entitled: state?.entitled ?? false,
          organizationEnabled: state?.isEnabled ?? module.enabledByDefault,
        })
        return (
          <li
            key={module.key}
            className="flex items-center justify-between gap-3 py-3"
          >
            <span className="font-medium">{module.label}</span>
            <div className="flex items-center gap-3">
              <span className="text-caption text-fg-muted">
                {ROW_LABEL[row.status]}
              </span>
              {row.action && can(access, 'settings.edit') ? (
                <form action={`/api/modules/${module.key}`} method="post">
                  <Button
                    type="submit"
                    variant="secondary"
                    size="sm"
                    name="isEnabled"
                    value={row.action === 'enable' ? 'true' : 'false'}
                  >
                    {row.action === 'enable' ? 'Enable' : 'Disable'}
                  </Button>
                </form>
              ) : null}
            </div>
          </li>
        )
      })}
    </ul>
  )
}

export default async function ModulesPage() {
  const access = await requireAppPermission('settings.view')
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <PageHeader>
        <PageTitle>Modules</PageTitle>
      </PageHeader>
      <Suspense fallback={null}>
        <ModuleList access={access} />
      </Suspense>
    </div>
  )
}
