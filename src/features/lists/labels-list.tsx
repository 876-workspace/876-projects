'use client'

import { useMemo } from 'react'
import type { Label, LabelListRow } from '@876/projects/contracts'

import type { PageAction } from '@/design-system/adaptive/actions/types'
import { LabelGroupSelect } from '@/features/projects/components/label-group-select'
import type { ServedRows } from '@/lib/views/view-list-request'

import { NONE, RecordName } from './list-cells'
import { ListSection } from './list-section'
import type { ListDefinition, ListPage } from './list-types'

const labelHref = ({ id }: LabelListRow) => `/labels/${encodeURIComponent(id)}`

const Dot = ({ color }: { color: string }) => (
  <span
    aria-hidden="true"
    className="size-2.5 shrink-0 rounded-full"
    style={{ backgroundColor: color }}
  />
)

const labelsIn = ({ childCount }: LabelListRow) =>
  `Group with ${childCount} ${childCount === 1 ? 'label' : 'labels'}`

/** `groups` is set for people who may move a label into a group. */
const labelDefinition = (
  groups: readonly Label[] | null
): ListDefinition<LabelListRow> => ({
  copy: {
    section: 'Labels',
    noun: 'labels',
    empty: {
      title: 'No labels yet',
      description: 'Labels sort issues by topic across every project.',
    },
    noResults: { title: 'No labels match' },
    error: { title: 'Labels could not be loaded' },
  },
  searchPlaceholder: 'Search labels…',
  href: labelHref,
  columns: () => ({
    name: {
      cell: (label) => (
        <RecordName
          name={label.name}
          href={labelHref(label)}
          mark={<Dot color={label.color} />}
          detail={label.isGroup ? labelsIn(label) : null}
        />
      ),
    },
    group: {
      cell: (label) =>
        groups?.length && !label.isGroup ? (
          <LabelGroupSelect label={label} groups={groups} />
        ) : (
          (label.groupName ?? NONE)
        ),
    },
    description: {
      cell: ({ description }) => description ?? NONE,
      cellClassName: 'text-fg-muted',
    },
    color: { cell: ({ color }) => <Dot color={color} /> },
  }),
  phoneRow: () => ({
    label: ({ name }) => `Open ${name}`,
    leading: ({ color }) => <Dot color={color} />,
    primary: ({ name }) => name,
    secondary: (label) => [
      label.isGroup ? labelsIn(label) : label.groupName,
      label.description,
    ],
  }),
})

export function LabelsList({
  served,
  actions,
  groups,
}: {
  served: ServedRows<ListPage<LabelListRow>>
  actions: PageAction[]
  /** The label groups, when the person may edit labels. */
  groups: Label[] | null
}) {
  const definition = useMemo(() => labelDefinition(groups), [groups])
  return (
    <ListSection
      definition={definition}
      served={served}
      actions={actions}
      emptyAction={
        groups ? { label: 'New label', href: '/labels/new' } : undefined
      }
    />
  )
}
