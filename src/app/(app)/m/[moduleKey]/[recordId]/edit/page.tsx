import Link from 'next/link'
import { notFound } from 'next/navigation'

import { callerRoleKeys } from '@/lib/custom-modules/module-access'
import { loadModuleBundle } from '@/lib/custom-modules/record-pages'
import { serviceWithRoleKeys } from '@/lib/custom-modules/service-with-roles'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'

import { RecordEditForm } from './_components/record-edit-form.js'
import { Callout } from '@/design-system/data/callout'

export const metadata = { title: 'Edit record' }

type Props = { params: Promise<{ moduleKey: string; recordId: string }> }

export default async function EditRecordPage({ params }: Props) {
  const access = await requireAppAccess({
    module: 'custom-data',
    permission: 'projects.edit',
  })
  const { orgId } = await requireProjectsContext()
  const { moduleKey, recordId } = await params

  const roleKeys = callerRoleKeys(access.permissions)
  const loaded = await loadModuleBundle(orgId, roleKeys, moduleKey)
  if (loaded.status === 'not-found') notFound()
  if (loaded.status === 'error') {
    return (
      <div className="projects-page">
        <Callout
          tone="negative"
          role="alert"
          label="The record could not be loaded"
        >
          {loaded.error.message}
        </Callout>
      </div>
    )
  }

  const { bundle } = loaded
  const record = await serviceWithRoleKeys(
    roleKeys
  ).customModules.retrieveRecord(
    orgId,
    bundle.module.id,
    decodeURIComponent(recordId)
  )
  if (record.error?.code === 'projects/custom-record-not-found') notFound()
  if (record.error || !record.data) {
    return (
      <div className="projects-page">
        <Callout
          tone="negative"
          role="alert"
          label="The record could not be loaded"
        >
          {record.error?.message ?? 'The record could not be loaded.'}
        </Callout>
      </div>
    )
  }

  const base = `/m/${encodeURIComponent(bundle.module.key)}`

  return (
    <div className="projects-page">
      <p className="projects-eyebrow">
        <Link
          href={`${base}/${encodeURIComponent(record.data.id)}`}
          className="hover:text-fg"
        >
          {record.data.title}
        </Link>
      </p>
      <ProjectsPageHeader title="Edit record" />
      <RecordEditForm
        moduleId={bundle.module.id}
        moduleKey={bundle.module.key}
        record={record.data}
        fields={bundle.fields}
        statuses={bundle.statuses}
        layout={bundle.layout}
        cancelHref={`${base}/${encodeURIComponent(record.data.id)}`}
      />
    </div>
  )
}
