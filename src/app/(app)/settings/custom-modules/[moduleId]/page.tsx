import Link from 'next/link'
import type { LayoutEntity } from '@876/projects/contracts'
import { notFound } from 'next/navigation'

import { customModuleLayoutEntity } from '@/lib/custom-modules/module-access'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import {
  PageBack,
  PageDescription,
  PageHeader,
  PageTitle,
} from '@/design-system/layout/page'

import { CustomModuleDetailTabs } from './_components/custom-module-detail-tabs.js'
import { Callout } from '@/design-system/data/callout'

export const metadata = { title: 'Custom module' }

type Props = { params: Promise<{ moduleId: string }> }

export default async function CustomModuleDetailPage({ params }: Props) {
  await requireAppAccess({
    module: 'custom-data',
    permission: 'settings.edit',
  })
  const { orgId } = await requireProjectsContext()
  const { moduleId } = await params
  const decodedId = decodeURIComponent(moduleId)

  const [module, fields, statuses] = await Promise.all([
    projects.customModules.retrieveModule(orgId, decodedId),
    projects.customModules.listFields(orgId, decodedId),
    projects.customModules.listStatuses(orgId, decodedId),
  ])

  if (module.error?.code === 'projects/custom-module-not-found') notFound()
  if (module.error || !module.data) {
    return (
      <div className="flex min-w-0 flex-col gap-4">
        <PageBack href="/settings/custom-modules" label="Custom modules" />
        <p className="text-fg-muted text-caption font-medium max-md:hidden">
          <Link href="/settings/custom-modules" className="hover:text-fg">
            Custom modules
          </Link>
        </p>
        <Callout
          tone="negative"
          role="alert"
          label="The custom module could not be loaded"
        >
          {module.error?.message ?? 'The custom module could not be loaded.'}
        </Callout>
      </div>
    )
  }

  const entity = customModuleLayoutEntity(module.data.key) as LayoutEntity
  const layouts = await projects.layouts.list(orgId, { entity })
  const layout =
    layouts.data?.data.find((entry) => entry.entity === entity) ?? null

  const availableFields = [
    { fieldKey: 'title', label: 'Title' },
    ...(fields.data?.data ?? []).map((field) => ({
      fieldKey: `cf:${field.key}`,
      label: field.label,
    })),
  ]

  const loadError = fields.error ?? statuses.error

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <PageBack href="/settings/custom-modules" label="Custom modules" />
      <p className="text-fg-muted text-caption font-medium max-md:hidden">
        <Link href="/settings/custom-modules" className="hover:text-fg">
          Custom modules
        </Link>
      </p>
      <PageHeader>
        <PageTitle>{module.data.pluralName}</PageTitle>
        <PageDescription>
          {`${module.data.key} · ${module.data.scope === 'org' ? 'Organization' : 'Project'} scope`}
        </PageDescription>
      </PageHeader>
      {module.data.scope === 'org' || module.data.projectId ? (
        <Link
          href={`/settings/custom-modules/${encodeURIComponent(module.data.id)}/intake-form`}
          className="text-accent-fg self-start underline"
        >
          Manage record intake form
        </Link>
      ) : null}
      {loadError ? (
        <Callout
          tone="negative"
          role="alert"
          label="Some module settings could not be loaded"
        >
          {loadError.message}
        </Callout>
      ) : null}
      <CustomModuleDetailTabs
        module={module.data}
        fields={fields.data?.data ?? []}
        statuses={statuses.data?.data ?? []}
        layout={layout}
        availableFields={availableFields}
      />
    </div>
  )
}
