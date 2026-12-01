import Link from 'next/link'
import { notFound } from 'next/navigation'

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

export const metadata = { title: 'Edit layout' }

type Props = { params: Promise<{ layoutId: string }> }

export default async function EditLayoutPage({ params }: Props) {
  await requireAppPermission('settings.edit')
  const { orgId } = await requireProjectsContext()
  const { layoutId } = await params
  const decodedId = decodeURIComponent(layoutId)

  const [layout, projectFields, goalFields, workItemFields, types] =
    await Promise.all([
      projects.layouts.retrieve(orgId, decodedId),
      projects.projectCustomFields.list(orgId),
      projects.goals.customFields.list(orgId),
      projects.customFields.list(orgId),
      projects.workItemTypes.list(orgId),
    ])

  if (layout.error?.code === 'projects/layout-not-found') notFound()
  if (layout.error || !layout.data)
    return (
      <div className="flex min-w-0 flex-col gap-4">
        <PageBack href="/settings/layouts" label="Layouts" />
        <p className="text-fg-muted text-caption font-medium max-md:hidden">
          <Link href="/settings/layouts" className="hover:text-fg">
            Layouts
          </Link>
        </p>
        <Callout
          tone="negative"
          role="alert"
          label="The layout could not be loaded"
        >
          {layout.error?.message ?? 'The layout could not be loaded.'}
        </Callout>
      </div>
    )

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
        <PageTitle>Edit layout</PageTitle>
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
        mode="edit"
        layout={layout.data}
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
