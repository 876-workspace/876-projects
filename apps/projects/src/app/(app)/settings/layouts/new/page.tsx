import Link from 'next/link'
import type { Layout } from '@876/projects/contracts'

import { LayoutForm } from '@/features/projects/components/layout-form'
import {
  requireAppPermission,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { availableLayoutFields } from '@/lib/layout-available-fields'
import { projects } from '@/lib/clients/projects'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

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
  const [projectFields, milestoneFields, workItemFields, types] =
    await Promise.all([
      projects.projectCustomFields.list(orgId),
      projects.milestones.customFields.list(orgId),
      projects.customFields.list(orgId),
      projects.workItemTypes.list(orgId),
    ])

  const loadError =
    projectFields.error ??
    milestoneFields.error ??
    workItemFields.error ??
    types.error

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <p className="projects-eyebrow">
        <Link href="/settings/layouts" className="hover:text-fg">
          Layouts
        </Link>
      </p>
      <ProjectsPageHeader title="New layout" />
      {loadError ? (
        <ProjectsNotice
          title="Some layout options could not be loaded"
          description={loadError.message}
        />
      ) : null}
      <LayoutForm
        mode="create"
        layout={BLANK_LAYOUT}
        workItemTypes={types.data?.data ?? []}
        availableByEntity={availableLayoutFields({
          projectFields: projectFields.data?.data ?? [],
          milestoneFields: milestoneFields.data?.data ?? [],
          workItemFields: workItemFields.data?.data ?? [],
        })}
      />
    </div>
  )
}
