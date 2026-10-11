import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { IMPORT_SOURCE_VALUES, toUiImportJob } from '@/lib/integration-mappers'
import { integration } from '@/lib/clients/integration'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

import { ProjectsImportJobList } from './_components/import-job-list'
import { ImportUploadForm } from './_components/import-upload-form'

export const metadata = { title: 'Imports' }

export default async function ImportsPage() {
  await requireAppAccess({ module: 'projects', permission: 'projects.view' })
  const { orgId } = await requireProjectsContext()
  const result = await integration.listImportJobs(orgId)

  const jobs = (result.data?.data ?? []).map(toUiImportJob)

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <ProjectsPageHeader
        title="Imports"
        description="Files must be 5 MB or smaller."
      />
      <div className="flex min-w-0 flex-col gap-8">
        <section
          aria-label="New import"
          className="flex max-w-3xl flex-col gap-3"
        >
          <h2 className="text-fg text-[15px] font-medium">New import</h2>
          <ImportUploadForm sources={[...IMPORT_SOURCE_VALUES]} />
        </section>
        <section aria-label="Exports" className="flex flex-col gap-3">
          <h2 className="text-fg text-[15px] font-medium">Exports</h2>
          <div className="flex flex-wrap gap-2">
            <ProjectsButton
              variant="secondary"
              size="sm"
              href="/api/exports/work-items"
            >
              Export work items (CSV)
            </ProjectsButton>
            <ProjectsButton
              variant="secondary"
              size="sm"
              href="/api/exports/time-entries"
            >
              Export time entries (CSV)
            </ProjectsButton>
          </div>
        </section>
        <section aria-label="Import jobs" className="flex flex-col gap-3">
          <h2 className="text-fg text-[15px] font-medium">Jobs</h2>
          {result.error ? (
            <ProjectsNotice
              title="Import jobs could not be loaded"
              description={result.error.message}
            />
          ) : null}
          <ProjectsImportJobList jobs={jobs} />
          {jobs.length > 0 ? (
            <ul className="flex flex-col gap-2">
              {jobs.map((job) => (
                <li key={job.id}>
                  <a
                    href={`/settings/imports/${encodeURIComponent(job.id)}`}
                    className="focus-visible:outline-info rounded-sm text-[12px] font-medium underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2"
                  >
                    {job.id}
                  </a>
                </li>
              ))}
            </ul>
          ) : null}
        </section>
      </div>
    </div>
  )
}
