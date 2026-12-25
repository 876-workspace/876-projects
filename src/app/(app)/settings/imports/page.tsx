import Link from 'next/link'

import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { IMPORT_SOURCE_VALUES, toUiImportJob } from '@/lib/integration-mappers'
import { integration } from '@/lib/clients/integration'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/design-system/data/card'
import { PageTitle } from '@/design-system/layout/page'
import { PageHeader } from '@/design-system/adaptive/page-header/page-header'
import { buttonVariants } from '@/design-system/primitives/button'

import { ProjectsImportJobList } from './_components/import-job-list.js'
import { ImportUploadForm } from './_components/import-upload-form.js'

export const metadata = { title: 'Imports' }

export default async function ImportsPage() {
  await requireAppAccess({ module: 'projects', permission: 'projects.view' })
  const { orgId } = await requireProjectsContext()
  const result = await integration.listImportJobs(orgId)

  const jobs = (result.data?.data ?? []).map(toUiImportJob)

  return (
    <div className="flex min-w-0 flex-col">
      <PageHeader.Root>
        <PageHeader.Title>
          <PageTitle>Imports</PageTitle>
          <p className="sr-only">Files must be 5 MB or smaller.</p>
        </PageHeader.Title>
      </PageHeader.Root>
      <div className="flex min-w-0 flex-col gap-6">
        <div className="max-w-3xl">
          <Card>
            <CardHeader>
              <CardTitle role="heading" aria-level={2}>
                New import
              </CardTitle>
            </CardHeader>
            <CardContent>
              <ImportUploadForm sources={[...IMPORT_SOURCE_VALUES]} />
            </CardContent>
          </Card>
        </div>
        <Card>
          <CardHeader>
            <CardTitle role="heading" aria-level={2}>
              Exports
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex flex-wrap gap-2">
              <Link
                href="/api/exports/work-items"
                className={buttonVariants({ variant: 'secondary', size: 'sm' })}
              >
                Export work items (CSV)
              </Link>
              <Link
                href="/api/exports/time-entries"
                className={buttonVariants({ variant: 'secondary', size: 'sm' })}
              >
                Export time entries (CSV)
              </Link>
            </div>
          </CardContent>
        </Card>
        <ProjectsImportJobList jobs={jobs} error={result.error} />
      </div>
    </div>
  )
}
