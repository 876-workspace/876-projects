'use client'

import { useMemo } from 'react'

import { formatDay } from '@/features/finance/format-money'
import type { CustomModule } from '@/features/custom-modules/types'
import { CompleteList } from '@/features/lists/complete-list'
import { RecordName } from '@/features/lists/list-cells'
import { newAction } from '@/design-system/adaptive/actions/projects-common-actions'
import type { ListLoadError } from '@/design-system/adaptive/resource-list/types'
import { completeColumns } from '@/design-system/data/complete-table'
import { PageTitle } from '@/design-system/layout/page'

const scopeOf = ({ scope }: CustomModule) =>
  scope === 'org' ? 'Organization' : 'Project'

const count = (value: number, noun: string) =>
  `${value} ${value === 1 ? noun : `${noun}s`}`

const HEADER = {
  title: <PageTitle>Custom modules</PageTitle>,
  actions: [
    newAction(
      'settings.custom-modules',
      '/settings/custom-modules/new',
      'New module'
    ),
  ],
}

const COPY = {
  section: 'Custom modules',
  noun: 'modules',
  empty: {
    title: 'No custom modules yet',
    description:
      'Define your own record types with fields, statuses, and layouts.',
  },
  noResults: { title: 'No modules match' },
  error: { title: 'Custom modules could not be loaded' },
}

const SEARCH = {
  placeholder: 'Search modules…',
  text: (row: CustomModule) => `${row.pluralName} ${row.key}`,
}

/** The custom modules of the workspace. */
export function ProjectsCustomModuleList({
  modules,
  hrefBase,
  error,
}: {
  modules: readonly CustomModule[]
  hrefBase: string
  error?: ListLoadError | null
}) {
  const { columns, href, phoneRow } = useMemo(() => {
    const href = ({ id }: CustomModule) =>
      `${hrefBase.replace(/\/$/, '')}/${encodeURIComponent(id)}`
    return {
      href,
      columns: completeColumns<CustomModule>([
        {
          id: 'name',
          label: 'Name',
          value: (row) => row.pluralName,
          cell: (row) => (
            <RecordName
              name={row.pluralName}
              href={href(row)}
              detail={row.key}
            />
          ),
        },
        { id: 'scope', label: 'Scope', value: scopeOf, cell: scopeOf },
        {
          id: 'fields',
          label: 'Fields',
          value: (row) => row.fieldCount,
          cell: (row) => count(row.fieldCount, 'field'),
        },
        {
          id: 'records',
          label: 'Records',
          value: (row) => row.recordCount,
          cell: (row) => count(row.recordCount, 'record'),
        },
        {
          id: 'updated',
          label: 'Updated',
          value: (row) => row.updatedAt,
          cell: (row) => formatDay(row.updatedAt),
        },
      ]),
      phoneRow: {
        label: (row: CustomModule) => `Open ${row.pluralName}`,
        primary: (row: CustomModule) => row.pluralName,
        secondary: (row: CustomModule) => [
          scopeOf(row),
          count(row.fieldCount, 'field'),
          count(row.recordCount, 'record'),
        ],
      },
    }
  }, [hrefBase])

  return (
    <CompleteList
      surface="page"
      resource="projects.custom-modules"
      copy={COPY}
      rows={modules}
      columns={columns}
      phoneRow={phoneRow}
      href={href}
      search={SEARCH}
      header={HEADER}
      error={error}
    />
  )
}
