import Link from 'next/link'
import { notFound } from 'next/navigation'

import { callerRoleKeys } from '@/lib/custom-modules/module-access'
import { loadModuleBundle } from '@/lib/custom-modules/record-pages'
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

import { RecordCreateForm } from './_components/record-create-form.js'
import { Callout } from '@/design-system/data/callout'

export const metadata = { title: 'New record' }

type Props = { params: Promise<{ moduleKey: string }> }

export default async function NewRecordPage({ params }: Props) {
  const access = await requireAppAccess({
    module: 'custom-data',
    permission: 'projects.edit',
  })
  const { orgId } = await requireProjectsContext()
  const { moduleKey } = await params

  const loaded = await loadModuleBundle(
    orgId,
    callerRoleKeys(access.permissions),
    moduleKey
  )
  if (loaded.status === 'not-found') notFound()
  if (loaded.status === 'error') {
    return (
      <Page>
        <Callout
          tone="negative"
          role="alert"
          label="The record form could not be loaded"
        >
          {loaded.error.message}
        </Callout>
      </Page>
    )
  }

  const { bundle } = loaded
  const base = `/m/${encodeURIComponent(bundle.module.key)}`

  return (
    <Page>
      <PageBack href={base} label={bundle.module.pluralName} />
      <p className="text-fg-muted text-caption font-medium max-md:hidden">
        <Link href={base} className="hover:text-fg">
          {bundle.module.pluralName}
        </Link>
      </p>
      <PageHeader>
        <PageTitle>{`New ${bundle.module.singularName}`}</PageTitle>
      </PageHeader>
      {bundle.loadError ? (
        <Callout
          tone="negative"
          role="alert"
          label="Some form options could not be loaded"
        >
          {bundle.loadError.message}
        </Callout>
      ) : null}
      <RecordCreateForm
        moduleId={bundle.module.id}
        moduleKey={bundle.module.key}
        pluralName={bundle.module.pluralName}
        projectId={null}
        fields={bundle.fields}
        statuses={bundle.statuses}
        layout={bundle.layout}
        cancelHref={base}
        successHrefBase={base}
      />
    </Page>
  )
}
