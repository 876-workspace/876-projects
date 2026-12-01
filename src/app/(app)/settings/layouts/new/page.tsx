import Link from 'next/link'
import type { Layout } from '@876/projects/contracts'

import { LayoutForm } from '@/features/projects/components/layout-form'
import {
  requireAppPermission,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { availableLayoutFields } from '@/lib/layout-available-fields'
import { projects } from '@/lib/clients/projects'
import {
  PageBack,
  PageHeader,
  PageTitle,
} from '@/design-system/layout/page'
import { Callout } from '@/design-system/data/callout'

export const metadata = { title: 'New layout' }

const BLANK_LAYOUT: Layout = {
  object: 'projects.layout',
  id: null,
  entity: 'project',
  workItemTypeId: null,
  name: '',
  version: 1,
  isDefault: false,
  builtIn: false,
  sections: [
    {
      key: 'section-1',
      title: 'Details',
      columns: 1,
      fields: [
        { fieldKey: 'title', width: 1, visible: true },
        { fieldKey: 'description', width: 1, visible: true },
      ],
    },
  ],
  rules: [],
}

export default async function NewLayoutPage() {
  await requireAppPermission('settings.edit')
  const { orgId } = await requireProjectsContext()
  const [projectFields, goalFields, workItemFields, types] = await Promise.all([
    projects.projectCustomFields.list(orgId),
    projects.goals.customFields.list(orgId),
    projects.customFields.list(orgId),
    projects.workItemTypes.list(orgId),
  ])

  const loadError =
    projectFields.error ??
    goalFields.error ??
    workItemFields.error ??
    types.error

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <PageBack href="/settings/layouts" label="Layouts" />
      <p className="text-fg-muted text-caption font-medium max-md:hidden">
        <Link href="/settings/layouts" className="hover:text-fg">
          Layouts
        </Link>
      </p>
      <PageHeader>
        <PageTitle>New layout</PageTitle>
      </PageHeader>
      {loadError ? (
        <Callout
          tone="negative"
          role="alert"
          label="Some layout options could not be loaded"
        >
          {loadError.message}
        </Callout>
      ) : null}
      <LayoutForm
        mode="create"
        layout={BLANK_LAYOUT}
        workItemTypes={types.data?.data ?? []}
        availableByEntity={availableLayoutFields({
          projectFields: projectFields.data?.data ?? [],
          goalFields: goalFields.data?.data ?? [],
          workItemFields: workItemFields.data?.data ?? [],
        })}
      />
    </div>
  )
}
