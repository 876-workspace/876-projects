import Link from 'next/link'
import { notFound } from 'next/navigation'
import { LAYOUT_SYSTEM_FIELD_KEYS } from '@876/projects/layout-rules'

import {
  requireAppPermission,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { serviceBlueprintToUi } from '@/lib/automation-mappers'
import { projects } from '@/lib/clients/projects'
import {
  PageBack,
  PageDescription,
  PageHeader,
  PageTitle,
} from '@/design-system/layout/page'

import { BlueprintForm } from './_components/blueprint-form.js'
import { Callout } from '@/design-system/data/callout'

export const metadata = { title: 'Workflow blueprint' }

type Props = { params: Promise<{ workItemTypeId: string }> }

const BLUEPRINT_PERMISSION_OPTIONS = [
  'projects.view',
  'projects.edit',
  'projects.issues.create',
  'projects.labels.create',
  'projects.layouts.create',
  'issues.view',
  'issues.create',
  'issues.edit',
  'labels.view',
  'labels.create',
  'settings.edit',
]

export default async function WorkflowBlueprintPage({ params }: Props) {
  await requireAppPermission('settings.edit')
  const { orgId } = await requireProjectsContext()
  const { workItemTypeId } = await params
  const decodedId = decodeURIComponent(workItemTypeId)

  const [types, blueprint, states, fields] = await Promise.all([
    projects.workItemTypes.list(orgId),
    projects.workflows.getBlueprint(orgId, decodedId),
    projects.workflowStates.list(orgId),
    projects.customFields.list(orgId),
  ])

  const type = (types.data?.data ?? []).find((entry) => entry.id === decodedId)
  if (!type && types.data) notFound()

  if (blueprint.error || !blueprint.data)
    return (
      <div className="flex min-w-0 flex-col gap-4">
        <PageBack href="/settings/workflows" label="Workflows" />
        <p className="text-fg-muted text-caption font-medium max-md:hidden">
          <Link href="/settings/workflows" className="hover:text-fg">
            Workflows
          </Link>
        </p>
        <Callout
          tone="negative"
          role="alert"
          label="The blueprint could not be loaded"
        >
          {blueprint.error?.message ?? 'The blueprint could not be loaded.'}
        </Callout>
      </div>
    )

  const loadError = types.error ?? states.error ?? fields.error

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <PageBack href="/settings/workflows" label="Workflows" />
      <p className="text-fg-muted text-caption font-medium max-md:hidden">
        <Link href="/settings/workflows" className="hover:text-fg">
          Workflows
        </Link>
      </p>
      <PageHeader>
        <PageTitle>{`${type?.name ?? 'Work item type'} blueprint`}</PageTitle>
        <PageDescription>
          Transitions say which state changes are allowed and what each one
          requires. An empty blueprint keeps every state change allowed.
        </PageDescription>
      </PageHeader>
      {loadError ? (
        <Callout
          tone="negative"
          role="alert"
          label="Some blueprint options could not be loaded"
        >
          {loadError.message}
        </Callout>
      ) : null}
      <BlueprintForm
        workItemTypeId={decodedId}
        typeName={type?.name ?? 'Blueprint'}
        initial={serviceBlueprintToUi(blueprint.data)}
        availableStates={(states.data?.data ?? []).map((state) => ({
          key: state.key,
          label: state.name,
        }))}
        availableFieldKeys={[
          ...LAYOUT_SYSTEM_FIELD_KEYS,
          ...(fields.data?.data ?? [])
            .filter(
              (field) =>
                !field.typeIds.length || field.typeIds.includes(decodedId)
            )
            .map((field) => `cf:${field.key}`),
        ]}
        permissionOptions={BLUEPRINT_PERMISSION_OPTIONS}
      />
    </div>
  )
}
