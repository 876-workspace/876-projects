import { formatDay } from '@876/projects-ui/finance/format-money'
import type { ImportJob } from '@876/projects-ui/platform/types'

import { StatusDot } from '@/design-system/data/status-dot'
import { ProjectsTableCard } from '@/design-system/data/projects-table-card'

export const IMPORT_JOB_SOURCE_LABELS: Record<ImportJob['source'], string> = {
  csv: 'CSV',
  'jira-csv': 'Jira CSV',
  'jira-json': 'Jira JSON',
  'trello-json': 'Trello JSON',
  'asana-csv': 'Asana CSV',
  'zoho-csv': 'Zoho CSV',
}

export const IMPORT_JOB_STATUS_LABELS: Record<ImportJob['status'], string> = {
  previewing: 'Previewing',
  ready: 'Ready',
  committing: 'Committing',
  completed: 'Completed',
  failed: 'Failed',
}

function statusTone(status: ImportJob['status']) {
  if (status === 'completed') return 'positive' as const
  if (status === 'failed') return 'negative' as const
  return 'neutral' as const
}

/** Projects-owned import job list. */
export function ProjectsImportJobList({
  jobs,
}: {
  jobs: readonly ImportJob[]
}) {
  if (jobs.length === 0) {
    return (
      <ProjectsTableCard title="Jobs">
        <p className="text-fg-muted py-12 text-center text-[12.5px]">
          No import jobs yet
        </p>
      </ProjectsTableCard>
    )
  }

  return (
    <ProjectsTableCard title="Jobs" footer={`${jobs.length} jobs in this view`}>
      <ul data-slot="import-job-list" className="flex flex-col">
        {jobs.map((job) => (
          <li key={job.id} className="border-line border-b py-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-fg text-[12.5px] font-medium">
                {IMPORT_JOB_SOURCE_LABELS[job.source]}
              </span>
              <StatusDot tone={statusTone(job.status)}>
                {IMPORT_JOB_STATUS_LABELS[job.status]}
              </StatusDot>
            </div>
            <p className="text-fg-muted mt-2 text-[11.5px] tabular-nums">
              {job.rowCount} rows · {job.errorCount} errors ·{' '}
              {job.importedCount} imported
            </p>
            <p className="text-fg-muted mt-1 text-[11.5px]">
              Created {formatDay(job.createdAt)}
            </p>
          </li>
        ))}
      </ul>
    </ProjectsTableCard>
  )
}
