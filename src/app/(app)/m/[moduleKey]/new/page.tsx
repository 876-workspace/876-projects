import Link from 'next/link'
import { notFound } from 'next/navigation'

import { callerRoleKeys } from '@/lib/custom-modules/module-access'
import { loadModuleBundle } from '@/lib/custom-modules/record-pages'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

import { RecordCreateForm } from './_components/record-create-form.js'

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
      <div className="projects-page">
        <ProjectsNotice
          title="The record form could not be loaded"
          description={loaded.error.message}
        />
      </div>
    )
  }

  const { bundle } = loaded
  const base = `/m/${encodeURIComponent(bundle.module.key)}`

  return (
    <div className="projects-page">
      <p className="projects-eyebrow">
        <Link href={base} className="hover:text-fg">
          {bundle.module.pluralName}
        </Link>
      </p>
      <ProjectsPageHeader title={`New ${bundle.module.singularName}`} />
      {bundle.loadError ? (
        <ProjectsNotice
          title="Some form options could not be loaded"
          description={bundle.loadError.message}
        />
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
    </div>
  )
}
