import { Suspense } from 'react'
import Link from 'next/link'
import {
  PROJECTS_MODULE_CATALOG,
  moduleSetupPreferenceKey,
} from '@876/projects/settings-catalog'
import { can, hasModule } from '@876/projects/shared/core/access/index'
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
import type { AccessContext } from '@876/projects/shared/core/access/index'
import {
  resolveModuleRowStatus,
  type ModuleRowStatus,
} from './_lib/module-row-status.js'
import { resolveModuleSetupStatus } from './_lib/module-setup-status.js'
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
  const preferenceKeys = PROJECTS_MODULE_CATALOG.flatMap((module) => [
    ...module.setup.preferenceKeys,
    moduleSetupPreferenceKey(module.key),
  ])
  const [result, preferences] = await Promise.all([
    projects.modules.list(orgId),
    projects.preferences.list(orgId, { keys: [...new Set(preferenceKeys)] }),
  ])
  if (result.error)
    return (
      <Callout tone="negative" role="alert" label="Modules could not be loaded">
        {result.error.message}
      </Callout>
    )
  const values = new Map(
    (preferences.data ?? []).map((item) => [item.key, item])
  )
  return (
    <>
      {preferences.error ? (
        <Callout
          tone="negative"
          role="alert"
          label="Setup state could not be loaded"
        >
          {preferences.error.message}
        </Callout>
      ) : null}
      <ul className="divide-line divide-y">
        {PROJECTS_MODULE_CATALOG.map((module) => {
          const state = result.data.data.find(
            (row) => row.module === module.key
          )
          const row = resolveModuleRowStatus({
            optional: module.optional,
            entitled: state?.entitled ?? false,
            organizationEnabled: state?.isEnabled ?? module.enabledByDefault,
          })
          const setupKey = moduleSetupPreferenceKey(module.key)
          const setup = values.get(setupKey)
          const status = resolveModuleSetupStatus(row.status, setup?.value)
          // Some owner screens (e.g. Agents and project-level Finance) are reached
          // through the Projects module, not from the feature's own root.
          const linkModule =
            module.setup.href === '/projects' ||
            module.setup.href === '/settings/agents'
              ? 'projects'
              : module.key
          const showLink =
            hasModule(access, linkModule) &&
            can(access, module.setup.permission)
          return (
            <li key={module.key} className="flex flex-col gap-3 py-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="font-medium">{module.label}</span>
                <div className="flex items-center gap-3">
                  <span className="text-caption text-fg-muted">
                    {ROW_LABEL[row.status]}
                  </span>
                  <span className="text-caption text-fg-muted">{status}</span>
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
              </div>
              {row.status === 'enabled' ? (
                <details className="text-small">
                  <summary className="text-info w-fit cursor-pointer">
                    Setup steps and preferences
                  </summary>
                  <ol className="my-2 list-decimal space-y-1 pl-5">
                    {module.setup.steps.map((step) => (
                      <li key={step}>{step}</li>
                    ))}
                  </ol>
                  {module.setup.preferenceKeys.length > 0 ? (
                    <dl className="text-caption mb-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
                      {module.setup.preferenceKeys.map((key, index) => {
                        const definition = module.preferences[index]
                        const current = values.get(key)
                        const format = (value: unknown) =>
                          typeof value === 'boolean'
                            ? value
                              ? 'On'
                              : 'Off'
                            : typeof value === 'string'
                              ? value.replaceAll('-', ' ')
                              : 'Unavailable'
                        return (
                          <div className="contents" key={key}>
                            <dt>{definition?.label ?? 'Preference'}</dt>
                            <dd>
                              {current ? format(current.value) : 'Unavailable'}{' '}
                              · Default: {format(definition?.default)}
                            </dd>
                          </div>
                        )
                      })}
                    </dl>
                  ) : null}
                  <div className="flex flex-wrap items-center gap-3">
                    {showLink ? (
                      <Link
                        className="text-info underline"
                        href={module.setup.href}
                      >
                        Open setup
                      </Link>
                    ) : null}
                    {setup &&
                    can(access, 'settings.edit') &&
                    !setup.lockedBy ? (
                      <form
                        action={`/api/preferences/${encodeURIComponent(setupKey)}`}
                        method="post"
                      >
                        <input
                          type="hidden"
                          name="scopeType"
                          value="organization"
                        />
                        <input type="hidden" name="scopeId" value={orgId} />
                        <input
                          type="hidden"
                          name="expectedRevision"
                          value={setup.revision ?? 0}
                        />
                        <input
                          type="hidden"
                          name="returnTo"
                          value="/settings/modules"
                        />
                        <Button
                          type="submit"
                          variant="secondary"
                          size="sm"
                          name="value"
                          value={setup.value === true ? 'false' : 'true'}
                        >
                          {setup.value === true
                            ? 'Mark as needing review'
                            : 'Mark setup reviewed'}
                        </Button>
                      </form>
                    ) : null}
                  </div>
                </details>
              ) : null}
            </li>
          )
        })}
      </ul>
    </>
  )
}

export default async function ModulesPage({
  searchParams,
}: {
  searchParams?: Promise<{ error?: string }>
} = {}) {
  const access = await requireAppPermission('settings.view')
  const error = (await searchParams)?.error
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <PageHeader>
        <PageTitle>Modules</PageTitle>
        <PageDescription>
          Review setup per module. Marking it reviewed does not enable the
          module or verify the steps.
        </PageDescription>
      </PageHeader>
      {error ? (
        <Callout
          tone="negative"
          role="alert"
          label="Setup review could not be saved"
        >
          {error}
        </Callout>
      ) : null}
      <Suspense fallback={null}>
        <ModuleList access={access} />
      </Suspense>
    </div>
  )
}
