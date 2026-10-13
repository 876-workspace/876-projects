import Link from 'next/link'
import { notFound } from 'next/navigation'

import { LayoutForm } from '@/features/projects/components/layout-form'
import {
  requireAppPermission,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { availableLayoutFields } from '@/lib/layout-available-fields'
import { projects } from '@/lib/clients/projects'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

export const metadata = { title: 'Edit layout' }

type Props = { params: Promise<{ layoutId: string }> }

export default async function EditLayoutPage({ params }: Props) {
  await requireAppPermission('settings.edit')
  const { orgId } = await requireProjectsContext()
  const { layoutId } = await params
  const decodedId = decodeURIComponent(layoutId)

  const [layout, projectFields, milestoneFields, workItemFields, types] =
    await Promise.all([
      projects.layouts.retrieve(orgId, decodedId),
      projects.projectCustomFields.list(orgId),
      projects.milestones.customFields.list(orgId),
      projects.customFields.list(orgId),
      projects.workItemTypes.list(orgId),
    ])

  if (layout.error?.code === 'projects/layout-not-found') notFound()
  if (layout.error || !layout.data)
    return (
      <div className="flex min-w-0 flex-col gap-4">
        <p className="projects-eyebrow">
          <Link href="/settings/layouts" className="hover:text-fg">
            Layouts
          </Link>
        </p>
        <ProjectsNotice
          title="The layout could not be loaded"
          description={
            layout.error?.message ?? 'The layout could not be loaded.'
          }
        />
      </div>
    )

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
      <ProjectsPageHeader title="Edit layout" />
      {loadError ? (
        <ProjectsNotice
          title="Some layout options could not be loaded"
          description={loadError.message}
        />
      ) : null}
      <LayoutForm
        mode="edit"
        layout={layout.data}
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
