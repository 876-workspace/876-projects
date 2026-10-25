import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { IMPORT_SOURCE_VALUES, toUiImportJob } from '@/lib/integration-mappers'
import { integration } from '@/lib/clients/integration'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsCard } from '@/design-system/primitives/projects-card'
import { ProjectsSectionHeading } from '@/design-system/primitives/projects-section-heading'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

import { ProjectsImportJobList } from './_components/import-job-list.js'
import { ImportUploadForm } from './_components/import-upload-form.js'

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
        <div className="max-w-3xl">
          <ProjectsCard>
            <ProjectsSectionHeading title="New import" />
            <ImportUploadForm sources={[...IMPORT_SOURCE_VALUES]} />
          </ProjectsCard>
        </div>
        <ProjectsCard>
          <ProjectsSectionHeading title="Exports" />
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
        </ProjectsCard>
        <div className="flex flex-col gap-3">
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
                    className="focus-visible:outline-info text-caption rounded-sm font-medium underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2"
                  >
                    {job.id}
                  </a>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </div>
    </div>
  )
}
