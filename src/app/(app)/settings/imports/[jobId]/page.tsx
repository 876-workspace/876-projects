import Link from 'next/link'
import { notFound } from 'next/navigation'

import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import {
  toUiImportPreview,
  toUiUnmappedFields,
} from '@/lib/integration-mappers'
import { integration } from '@/lib/clients/integration'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsTableCard } from '@/design-system/data/projects-table-card'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

import { ImportJobCommitPanel } from './_components/import-job-commit-panel.js'
import { ProjectsImportPreviewTable } from './_components/import-preview-table.js'
import { ProjectsUnmappedFieldsTable } from './_components/unmapped-fields-table.js'

export const metadata = { title: 'Import job' }

type Props = { params: Promise<{ jobId: string }> }

export default async function ImportJobPage({ params }: Props) {
  await requireAppAccess({ module: 'projects', permission: 'projects.view' })
  const { orgId } = await requireProjectsContext()
  const { jobId } = await params
  const decodedId = decodeURIComponent(jobId)

  const [job, rows] = await Promise.all([
    integration.retrieveImportJob(orgId, decodedId),
    integration.listImportJobRows(orgId, decodedId),
  ])

  if (job.error?.code === 'projects/import-job-not-found') notFound()
  if (job.error || !job.data)
    return (
      <div className="flex min-w-0 flex-col gap-4">
        <p className="projects-eyebrow">
          <Link href="/settings/imports" className="hover:text-fg">
            Imports
          </Link>
        </p>
        <ProjectsNotice
          title="The import job could not be loaded"
          description={
            job.error?.message ?? 'The import job could not be loaded.'
          }
        />
      </div>
    )

  const preview = toUiImportPreview(job.data.preview)
  const unmapped = toUiUnmappedFields(job.data.source, job.data.unmappedFields)

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <p className="projects-eyebrow">
        <Link href="/settings/imports" className="hover:text-fg">
          Imports
        </Link>
      </p>
      <ProjectsPageHeader
        title="Import job"
        description={`${job.data.source} · ${job.data.status} · ${job.data.rowCount} rows · ${job.data.successCount} ready · ${job.data.failureCount} with errors`}
      />
      <div className="flex max-w-4xl flex-col gap-8">
        <ProjectsTableCard
          title="Preview"
          footer={`${preview.length} rows in this view`}
        >
          <ProjectsImportPreviewTable rows={preview} />
        </ProjectsTableCard>
        <ProjectsTableCard
          title="Unmapped fields"
          footer={`${unmapped.length} fields in this view`}
        >
          <ProjectsUnmappedFieldsTable fields={unmapped} />
        </ProjectsTableCard>
        {rows.error ? (
          <ProjectsNotice
            title="Import rows could not be loaded"
            description={rows.error.message}
          />
        ) : null}
        <ImportJobCommitPanel
          jobId={job.data.id}
          status={job.data.status}
          failureCount={job.data.failureCount}
        />
      </div>
    </div>
  )
}
