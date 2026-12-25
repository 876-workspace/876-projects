'use client'

import { useMemo } from 'react'
import type { CustomRecordListRow } from '@876/projects/contracts'
import { moduleFieldId } from '@876/projects/views'

import type { PageAction } from '@/design-system/adaptive/actions/types'
import type { StateAction } from '@/design-system/adaptive/states/list-states'
import type { ViewTableColumn } from '@/design-system/data/table-view'
import { formatDate } from '@/features/projects/format-date'
import type { ServedRows } from '@/lib/views/view-list-request'

import {
  DateCell,
  NONE,
  PersonCell,
  ProjectCell,
  RecordName,
} from './list-cells'
import { ListSection } from './list-section'
import type { ListDefinition, ListPage } from './list-types'
import type { ListedModule } from './load-module'
import { recordLayouts } from './record-layouts'
import { RecordStatus, recordValue } from './record-values'

type Row = CustomRecordListRow

function definitionFor(module: ListedModule): ListDefinition<Row> {
  const { fields, statuses, pluralName } = module
  const noun = pluralName.toLowerCase()
  const href = ({ id }: Row) =>
    `/m/${encodeURIComponent(module.key)}/${encodeURIComponent(id)}`
  const statusLabel = (statusKey: string) =>
    statuses.find(({ key }) => key === statusKey)?.label ?? 'Other status'
  return {
    copy: {
      section: pluralName,
      noun,
      empty: { title: `No ${noun} yet` },
      noResults: { title: `No ${noun} match` },
      error: { title: `${pluralName} could not be loaded` },
    },
    searchPlaceholder: `Search ${noun}…`,
    href,
    columns: ({ people, avatars }) => ({
      title: {
        cell: (record) => (
          <RecordName name={record.title} href={href(record)} />
        ),
      },
      status: {
        cell: ({ statusKey }) => (
          <RecordStatus statusKey={statusKey} statuses={statuses} />
        ),
      },
      updated: {
        cell: ({ updatedAt }) => <DateCell value={updatedAt} />,
        cellClassName: 'text-fg-muted tabular-nums',
      },
      project: {
        cell: ({ projectId, projectName }) => (
          <ProjectCell id={projectId} name={projectName} />
        ),
      },
      createdBy: {
        cell: ({ createdBy }) => (
          <PersonCell id={createdBy} people={people} avatars={avatars} />
        ),
      },
      created: {
        cell: ({ createdAt }) => <DateCell value={createdAt} />,
        cellClassName: 'text-fg-muted tabular-nums',
      },
      ...Object.fromEntries(
        fields.map((field): [string, ViewTableColumn<Row>] => [
          moduleFieldId(field.key),
          {
            cell: (record) => (
              <span className="block truncate">
                {recordValue(field, record, people) ?? NONE}
              </span>
            ),
            cellClassName: ['number', 'decimal', 'date'].includes(
              field.fieldType
            )
              ? 'tabular-nums'
              : undefined,
          },
        ])
      ),
    }),
    phoneRow: () => ({
      label: ({ title }) => `Open ${title}`,
      primary: ({ title }) => title,
      secondary: ({ statusKey, projectName }) => [
        statusLabel(statusKey),
        projectName,
      ],
      meta: ({ updatedAt }) => formatDate(updatedAt),
    }),
    groupValue: (record, field) => {
      if (field === 'status') return record.statusKey
      if (field === 'project') return record.projectId
      const key = fields.find((item) => moduleFieldId(item.key) === field)?.key
      const value = key === undefined ? null : record.fields[key]
      return typeof value === 'string' ? value : null
    },
    groupLabel: ({ projectId, projectName }, field) =>
      field === 'project'
        ? projectId
          ? (projectName ?? 'Private project')
          : 'No project'
        : undefined,
    layouts: recordLayouts({ module, href }),
  }
}

/** The records of a custom module, whose own fields are its columns. */
export function RecordsList({
  module,
  served,
  actions,
  emptyAction,
}: {
  module: ListedModule
  served: ServedRows<ListPage<Row>>
  actions: PageAction[]
  emptyAction?: StateAction
}) {
  const definition = useMemo(() => definitionFor(module), [module])
  return (
    <ListSection
      definition={definition}
      served={served}
      actions={actions}
      emptyAction={emptyAction}
    />
  )
}
