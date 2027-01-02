'use client'

import type { WorkItemType } from '@876/projects/contracts'

import { CompleteList } from '@/features/lists/complete-list'
import { RecordName } from '@/features/lists/list-cells'
import type { ListLoadError } from '@/design-system/adaptive/resource-list/types'
import { completeColumns } from '@/design-system/data/complete-table'
import { PageTitle } from '@/design-system/layout/page'

const blueprintHref = ({ id }: WorkItemType) =>
  `/settings/workflows/${encodeURIComponent(id)}`

const COLUMNS = completeColumns<WorkItemType>([
  {
    id: 'name',
    label: 'Work item type',
    value: (type) => type.name,
    cell: (type) => <RecordName name={type.name} href={blueprintHref(type)} />,
  },
  {
    id: 'key',
    label: 'Key',
    value: (type) => type.key,
    cellClassName: 'font-mono',
    cell: (type) => type.key,
  },
])

const PHONE_ROW = {
  label: (type: WorkItemType) => `Edit the ${type.name} blueprint`,
  primary: (type: WorkItemType) => type.name,
  secondary: (type: WorkItemType) => [type.key],
}

const HEADER = { title: <PageTitle>Workflows</PageTitle> }

const COPY = {
  section: 'Workflows',
  noun: 'types',
  empty: { title: 'No work item types yet' },
  noResults: { title: 'No types match' },
  error: { title: 'Work item types could not be loaded' },
}

const SEARCH = {
  placeholder: 'Search types…',
  text: (type: WorkItemType) => `${type.name} ${type.key}`,
}

/** Each work item type, which opens its blueprint. */
export function WorkflowList({
  types,
  error,
}: {
  types: readonly WorkItemType[]
  error?: ListLoadError | null
}) {
  return (
    <CompleteList
      surface="page"
      resource="projects.workflows"
      copy={COPY}
      rows={types}
      columns={COLUMNS}
      phoneRow={PHONE_ROW}
      href={blueprintHref}
      search={SEARCH}
      header={HEADER}
      error={error}
    />
  )
}
