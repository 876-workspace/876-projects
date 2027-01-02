'use client'

import { formatDay } from '@/features/finance/format-money'
import type { ImportJob } from '@/features/platform/types'
import { CompleteList } from '@/features/lists/complete-list'
import { RecordName } from '@/features/lists/list-cells'
import type { ListLoadError } from '@/design-system/adaptive/resource-list/types'
import { completeColumns } from '@/design-system/data/complete-table'
import { Badge } from '@/design-system/primitives/badge'

const SOURCE_LABELS: Record<ImportJob['source'], string> = {
  csv: 'CSV',
  'jira-csv': 'Jira CSV',
  'jira-json': 'Jira JSON',
  'trello-json': 'Trello JSON',
  'asana-csv': 'Asana CSV',
  'zoho-csv': 'Zoho CSV',
}

const STATUS_LABELS: Record<ImportJob['status'], string> = {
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

const jobHref = ({ id }: ImportJob) =>
  `/settings/imports/${encodeURIComponent(id)}`

const Status = ({ job }: { job: ImportJob }) => (
  <Badge variant="dot" tone={statusTone(job.status)}>
    {STATUS_LABELS[job.status]}
  </Badge>
)

const COLUMNS = completeColumns<ImportJob>([
  {
    id: 'source',
    label: 'Import',
    value: (row) => SOURCE_LABELS[row.source],
    cell: (row) => (
      <RecordName
        name={SOURCE_LABELS[row.source]}
        href={jobHref(row)}
        detail={row.id}
      />
    ),
  },
  {
    id: 'status',
    label: 'Status',
    value: (row) => STATUS_LABELS[row.status],
    cell: (row) => <Status job={row} />,
  },
  {
    id: 'rows',
    label: 'Rows',
    align: 'right',
    value: (row) => row.rowCount,
    cell: (row) => row.rowCount,
  },
  {
    id: 'errors',
    label: 'Errors',
    align: 'right',
    value: (row) => row.errorCount,
    cell: (row) => row.errorCount,
  },
  {
    id: 'imported',
    label: 'Imported',
    align: 'right',
    value: (row) => row.importedCount,
    cell: (row) => row.importedCount,
  },
  {
    id: 'created',
    label: 'Created',
    value: (row) => row.createdAt,
    cell: (row) => formatDay(row.createdAt),
  },
])

const PHONE_ROW = {
  label: (row: ImportJob) => `Open ${SOURCE_LABELS[row.source]} import`,
  primary: (row: ImportJob) => SOURCE_LABELS[row.source],
  secondary: (row: ImportJob) => [
    `${row.rowCount} rows`,
    `${row.errorCount} errors`,
    `${row.importedCount} imported`,
    formatDay(row.createdAt),
  ],
  meta: (row: ImportJob) => <Status job={row} />,
}

const COPY = {
  section: 'Import jobs',
  noun: 'jobs',
  empty: { title: 'No import jobs yet' },
  noResults: { title: 'No jobs match' },
  error: { title: 'Import jobs could not be loaded' },
}

const SEARCH = {
  placeholder: 'Search jobs…',
  text: (row: ImportJob) =>
    `${SOURCE_LABELS[row.source]} ${STATUS_LABELS[row.status]} ${row.id}`,
}

/** The imports that have run or are waiting. */
export function ProjectsImportJobList({
  jobs,
  error,
}: {
  jobs: readonly ImportJob[]
  error?: ListLoadError | null
}) {
  return (
    <CompleteList
      surface="page"
      resource="projects.imports"
      copy={COPY}
      rows={jobs}
      columns={COLUMNS}
      phoneRow={PHONE_ROW}
      href={jobHref}
      search={SEARCH}
      error={error}
    />
  )
}
