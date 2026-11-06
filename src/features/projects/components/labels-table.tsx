import { Fragment } from 'react'

import type { Label } from '@876/projects/contracts'

import {
  ProjectsTable,
  ProjectsTableEmpty,
} from '@/design-system/data/projects-table'
import { ProjectsTableCard } from '@/design-system/data/projects-table-card'

import { groupLabels } from '../label-groups.js'
import { LabelGroupSelect } from './label-group-select.js'

/** Projects-owned label list: groups with their child labels. */
export function ProjectsLabelsTable({
  labels,
  canEdit = false,
}: {
  labels: readonly Label[]
  canEdit?: boolean
}) {
  const { ungrouped, groups } = groupLabels(labels)
  const groupLabelRows = groups.map(({ group }) => group)
  const columns = [
    { key: 'label', header: 'Label' },
    { key: 'color', header: 'Color' },
    { key: 'description', header: 'Description' },
    ...(canEdit ? [{ key: 'group', header: 'Group' }] : []),
  ]
  const row = (label: Label, indent: boolean) => (
    <tr key={label.id}>
      <td>
        <span
          className={`text-fg text-small inline-flex items-center gap-1.5 font-medium whitespace-nowrap ${
            indent ? 'pl-4' : ''
          }`}
        >
          <span
            className="size-2 shrink-0 rounded-full"
            style={{ backgroundColor: label.color }}
            aria-hidden="true"
          />
          {label.name}
          {label.isGroup ? (
            <span className="text-fg-muted text-caption font-normal">
              (group, {groups.find((g) => g.group.id === label.id)?.children.length ?? 0} labels)
            </span>
          ) : null}
        </span>
      </td>
      <td className="text-fg-muted text-caption font-mono">{label.color}</td>
      <td className="text-fg-muted text-caption">{label.description || '—'}</td>
      {canEdit ? (
        <td>
          {label.isGroup ? (
            '—'
          ) : (
            <LabelGroupSelect label={label} groups={groupLabelRows} />
          )}
        </td>
      ) : null}
    </tr>
  )
  return (
    <ProjectsTableCard
      ariaLabel="Labels"
      description="Labels available to organize work. A group holds labels; an item carries at most one label of a group."
      footer={`${labels.length} labels`}
    >
      <ProjectsTable caption="Labels" columns={columns}>
        {labels.length === 0 ? (
          <ProjectsTableEmpty colSpan={columns.length} title="No labels yet" />
        ) : (
          <>
            {ungrouped.map((label) => row(label, false))}
            {groups.map(({ group, children }) => (
              <Fragment key={group.id}>
                {row(group, false)}
                {children.map((child) => row(child, true))}
              </Fragment>
            ))}
          </>
        )}
      </ProjectsTable>
    </ProjectsTableCard>
  )
}
