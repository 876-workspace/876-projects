'use client'

import { useMemo, useState } from 'react'
import type { Label } from '@876/projects/contracts'

import { CompleteList } from '@/features/lists/complete-list'
import { NONE, RecordName } from '@/features/lists/list-cells'
import { completeColumns } from '@/design-system/data/complete-table'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/design-system/overlays/dialog'

import { groupLabels } from '../label-groups.js'
import { LabelDefinitionActions } from './label-definition-actions'
import { LabelGroupSelect } from './label-group-select.js'

type LabelRow = {
  id: string
  label: Label
  indent: boolean
  childCount: number
}

const labelHref = ({ id }: LabelRow) => `/labels/${encodeURIComponent(id)}`

const Dot = ({ color }: { color: string }) => (
  <span
    className="size-2.5 shrink-0 rounded-full"
    style={{ backgroundColor: color }}
    aria-hidden="true"
  />
)

const groupRole = ({ label, childCount, indent }: LabelRow) =>
  label.isGroup
    ? `Group, ${childCount} ${childCount === 1 ? 'label' : 'labels'}`
    : indent
      ? 'In a group'
      : null

/** A label on a phone: its colour and name, then its group role and description. */
const PHONE_ROW = {
  label: (row: LabelRow) => `View ${row.label.name}`,
  leading: (row: LabelRow) => <Dot color={row.label.color} />,
  primary: (row: LabelRow) => row.label.name,
  secondary: (row: LabelRow) => [groupRole(row), row.label.description],
}

const SEARCH = {
  placeholder: 'Search labels…',
  text: (row: LabelRow) => `${row.label.name} ${row.label.description ?? ''}`,
}

/** Projects-owned label list: groups with their child labels. */
export function ProjectsLabelsTable({
  labels,
  canEdit = false,
  manageDefinitions = false,
  showArchived = false,
}: {
  labels: readonly Label[]
  canEdit?: boolean
  manageDefinitions?: boolean
  showArchived?: boolean
}) {
  const [managing, setManaging] = useState<Label | null>(null)
  const { rows, groups } = useMemo(() => {
    const { ungrouped, groups } = groupLabels(labels)
    const row = (label: Label, indent = false, childCount = 0): LabelRow => ({
      id: label.id,
      label,
      indent,
      childCount,
    })
    return {
      rows: [
        ...ungrouped.map((label) => row(label)),
        ...groups.flatMap(({ group, children }) => [
          row(group, false, children.length),
          ...children.map((child) => row(child, true)),
        ]),
      ],
      groups: groups.map(({ group }) => group),
    }
  }, [labels])

  const copy = useMemo(
    () => ({
      section: 'Labels',
      noun: 'labels',
      empty: {
        title: showArchived ? 'No archived labels' : 'No labels yet',
        ...(canEdit && !showArchived
          ? { action: { label: 'Add label', href: '/labels/new' } }
          : {}),
      },
      noResults: { title: 'No labels match' },
    }),
    [canEdit, showArchived]
  )

  const editsGroups = canEdit && !showArchived
  const manages = canEdit && manageDefinitions
  // The order is the grouping, so no column sorts.
  const columns = useMemo(
    () =>
      completeColumns<LabelRow>([
        {
          id: 'label',
          label: 'Label',
          cell: (row) => (
            <span className={row.indent ? 'block pl-4' : 'block'}>
              <RecordName
                name={row.label.name}
                href={labelHref(row)}
                mark={<Dot color={row.label.color} />}
                detail={row.label.isGroup ? groupRole(row) : null}
              />
            </span>
          ),
        },
        {
          id: 'color',
          label: 'Color',
          cellClassName: 'text-fg-muted font-mono',
          cell: ({ label }) => label.color,
        },
        {
          id: 'description',
          label: 'Description',
          cellClassName: 'text-fg-muted',
          cell: ({ label }) => label.description || NONE,
        },
        ...(editsGroups
          ? [
              {
                id: 'group',
                label: 'Group',
                cell: ({ label }: LabelRow) =>
                  label.isGroup ? (
                    NONE
                  ) : (
                    <LabelGroupSelect label={label} groups={groups} />
                  ),
              },
            ]
          : []),
        ...(manages
          ? [
              {
                id: 'actions',
                label: 'Manage',
                cellClassName: 'py-2 whitespace-normal',
                cell: ({ label }: LabelRow) => (
                  <LabelDefinitionActions key={label.updatedAt} label={label} />
                ),
              },
            ]
          : []),
      ]),
    [editsGroups, manages, groups]
  )
  const phoneRow = useMemo(
    () => ({
      ...PHONE_ROW,
      ...(manages
        ? {
            actions: (row: LabelRow) => [
              { label: 'View', href: labelHref(row) },
              { label: 'Manage', onSelect: () => setManaging(row.label) },
            ],
          }
        : {}),
    }),
    [manages]
  )

  return (
    <CompleteList
      surface="page"
      resource="projects.labels"
      copy={copy}
      rows={rows}
      columns={columns}
      phoneRow={phoneRow}
      href={manages ? undefined : labelHref}
      search={SEARCH}
    >
      <p className="text-fg-muted text-small">
        Labels available to organize work. A group holds labels; an item carries
        at most one label of a group.
      </p>
      <Dialog
        open={managing !== null}
        onOpenChange={(open) => {
          if (!open) setManaging(null)
        }}
      >
        <DialogContent>
          {managing ? (
            <>
              <DialogHeader>
                <DialogTitle>{managing.name}</DialogTitle>
              </DialogHeader>
              {editsGroups && !managing.isGroup ? (
                <LabelGroupSelect label={managing} groups={groups} />
              ) : null}
              <LabelDefinitionActions label={managing} />
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </CompleteList>
  )
}
