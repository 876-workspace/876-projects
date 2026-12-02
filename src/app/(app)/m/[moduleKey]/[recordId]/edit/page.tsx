import Link from 'next/link'
import { notFound } from 'next/navigation'

import { callerRoleKeys } from '@/lib/custom-modules/module-access'
import { loadModuleBundle } from '@/lib/custom-modules/record-pages'
import { serviceWithRoleKeys } from '@/lib/custom-modules/service-with-roles'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import {
  Page,
  PageBack,
  PageHeader,
  PageTitle,
} from '@/design-system/layout/page'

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
      <Page>
        <Callout
          tone="negative"
          role="alert"
          label="The record could not be loaded"
        >
          {loaded.error.message}
        </Callout>
      </Page>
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
      <Page>
        <Callout
          tone="negative"
          role="alert"
          label="The record could not be loaded"
        >
          {record.error?.message ?? 'The record could not be loaded.'}
        </Callout>
      </Page>
    )
  }

  const base = `/m/${encodeURIComponent(bundle.module.key)}`
  const detailHref = `${base}/${encodeURIComponent(record.data.id)}`

  return (
    <Page>
      <PageBack href={detailHref} label={record.data.title} />
      <p className="text-fg-muted text-caption font-medium max-md:hidden">
        <Link href={detailHref} className="hover:text-fg">
          {record.data.title}
        </Link>
      </p>
      <PageHeader>
        <PageTitle>Edit record</PageTitle>
      </PageHeader>
      <RecordEditForm
        moduleId={bundle.module.id}
        moduleKey={bundle.module.key}
        record={record.data}
        fields={bundle.fields}
        statuses={bundle.statuses}
        layout={bundle.layout}
        cancelHref={detailHref}
      />
    </Page>
  )
}
