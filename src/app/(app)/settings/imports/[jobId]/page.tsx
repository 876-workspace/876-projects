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
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/design-system/data/card'
import {
  PageBack,
  PageDescription,
  PageHeader,
  PageTitle,
} from '@/design-system/layout/page'

import { loadUsers } from '../../users/_data'
import { LinearPeopleMapping } from './_components/linear-people-mapping.js'
import { LinearReportPanel } from './_components/linear-report-panel.js'
import { LinearUnmatchedSections } from './_components/linear-unmatched-sections.js'
import { ImportJobCommitPanel } from './_components/import-job-commit-panel.js'
import { ProjectsImportPreviewTable } from './_components/import-preview-table.js'
import { ProjectsUnmappedFieldsTable } from './_components/unmapped-fields-table.js'
import { Callout } from '@/design-system/data/callout'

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
        <PageBack href="/settings/imports" label="Imports" />
        <p className="text-fg-muted text-caption font-medium max-md:hidden">
          <Link href="/settings/imports" className="hover:text-fg">
            Imports
          </Link>
        </p>
        <Callout
          tone="negative"
          role="alert"
          label="The import job could not be loaded"
        >
          {job.error?.message ?? 'The import job could not be loaded.'}
        </Callout>
      </div>
    )

  const isLinear = job.data.source === 'linear-api'
  const roster = isLinear ? await loadUsers(orgId) : null
  const members = (roster?.members ?? []).flatMap((member) =>
    member.status === 'active' && member.user_id
      ? [
          {
            userId: member.user_id,
            name:
              [member.first_name, member.last_name].filter(Boolean).join(' ') ||
              member.email ||
              member.user_id,
            email: member.email ?? null,
          },
        ]
      : []
  )
  const preview = toUiImportPreview(job.data.preview)
  const unmapped = toUiUnmappedFields(job.data.source, job.data.unmappedFields)

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <PageBack href="/settings/imports" label="Imports" />
      <p className="text-fg-muted text-caption font-medium max-md:hidden">
        <Link href="/settings/imports" className="hover:text-fg">
          Imports
        </Link>
      </p>
      <PageHeader>
        <PageTitle>Import job</PageTitle>
        <PageDescription>
          {`${job.data.source} · ${job.data.status} · ${job.data.rowCount} rows · ${job.data.successCount} ready · ${job.data.failureCount} with errors`}
        </PageDescription>
      </PageHeader>
      <div className="flex max-w-4xl flex-col gap-8">
        <Card>
          <CardHeader>
            <CardTitle>Preview</CardTitle>
          </CardHeader>
          <CardContent className="px-0">
            <ProjectsImportPreviewTable rows={preview} />
          </CardContent>
          <CardFooter className="text-fg-muted text-caption border-t">
            {`${preview.length} rows in this view`}
          </CardFooter>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Unmapped fields</CardTitle>
          </CardHeader>
          <CardContent className="px-0">
            <ProjectsUnmappedFieldsTable fields={unmapped} />
          </CardContent>
          <CardFooter className="text-fg-muted text-caption border-t">
            {`${unmapped.length} fields in this view`}
          </CardFooter>
        </Card>
        <LinearUnmatchedSections unmatched={job.data.unmatched ?? null} />
        {isLinear ? (
          <>
            <LinearPeopleMapping
              jobId={job.data.id}
              people={job.data.people ?? []}
              members={members}
              editable={
                job.data.status === 'preview' &&
                job.data.fetchStatus === 'complete'
              }
            />
            <LinearReportPanel
              jobId={job.data.id}
              report={job.data.report ?? null}
            />
          </>
        ) : null}
        {rows.error ? (
          <Callout
            tone="negative"
            role="alert"
            label="Import rows could not be loaded"
          >
            {rows.error.message}
          </Callout>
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
