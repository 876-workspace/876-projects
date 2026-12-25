'use client'

import { useMemo, useState, type ReactNode } from 'react'
import type { TimeEntryListRow, TimeTotals } from '@876/projects/contracts'

import { useActionCommands } from '@/design-system/adaptive/actions/action-commands'
import type { PageAction } from '@/design-system/adaptive/actions/types'
import { CheckCircle, PlusIcon } from '@/components/ui/icons'
import { formatDate } from '@/features/projects/format-date'
import { entryTimeValue } from '@/features/time/components/time-entry-input'
import { formatMinutesToHMM } from '@/features/time/ui/duration'
import { timeClient } from '@/lib/client/time'
import type { ServedRows } from '@/lib/views/view-list-request'

import { FormDialog, formResult } from './form-dialog'
import {
  DateCell,
  NONE,
  PersonCell,
  ProjectCell,
  RecordName,
  StatusCell,
} from './list-cells'
import { ListSection } from './list-section'
import type { ListDefinition, ListFooter, ListPage } from './list-types'
import type { PickedRecord } from './record-picker'
import { TimeEntryDialog } from './time-entry-dialog'
import { timeStatus } from './time-status'

const ADD = 'time.add'

/** What the time was spent on; the project alone when nothing narrower is known. */
const workOf = ({
  issue,
  goalName,
  taskListName,
  projectName,
}: TimeEntryListRow) =>
  issue?.title ?? goalName ?? taskListName ?? projectName ?? 'Private project'

const workHref = ({ issue, projectId, projectName }: TimeEntryListRow) =>
  issue
    ? `/issues/${encodeURIComponent(issue.identifier)}`
    : projectName
      ? `/projects/${encodeURIComponent(projectId)}`
      : undefined

/** A submitted or approved timesheet holds its entries as they were sent. */
const isLocked = ({ approvalStatus }: TimeEntryListRow) =>
  approvalStatus === 'submitted' || approvalStatus === 'approved'

const durationOf = ({ durationMinutes, endedAt }: TimeEntryListRow) =>
  durationMinutes !== null
    ? formatMinutesToHMM(durationMinutes)
    : endedAt === null
      ? 'Running'
      : null

/** Every entry the view matches, added up by the server. */
const footer = (
  rows: readonly TimeEntryListRow[],
  totals: TimeTotals | undefined
): ListFooter => {
  const count = totals?.entryCount ?? rows.length
  return {
    summary: `${count} ${count === 1 ? 'entry' : 'entries'}`,
    totals: totals
      ? {
          duration: formatMinutesToHMM(totals.totalMinutes),
          billable: formatMinutesToHMM(totals.billableMinutes),
        }
      : {},
  }
}

const definition: ListDefinition<TimeEntryListRow> = {
  copy: {
    section: 'Time',
    noun: 'time entries',
    empty: { title: 'No time logged yet' },
    noResults: { title: 'No time entries match' },
    error: { title: 'Time entries could not be loaded' },
  },
  searchPlaceholder: 'Search time…',
  href: workHref,
  footer,
  columns: (context) => ({
    work: {
      cell: (entry) => (
        <RecordName
          name={workOf(entry)}
          href={workHref(entry)}
          detail={
            entry.issue || entry.goalName || entry.taskListName
              ? [entry.issue?.identifier, entry.projectName]
                  .filter(Boolean)
                  .join(' · ')
              : entry.note
          }
        />
      ),
    },
    date: {
      cell: ({ startedAt }) => <DateCell value={startedAt} />,
      cellClassName: 'tabular-nums',
    },
    time: {
      cell: ({ startedAt, endedAt }) =>
        `${entryTimeValue(startedAt)} – ${endedAt === null ? 'now' : entryTimeValue(endedAt)}`,
      cellClassName: 'text-fg-muted tabular-nums',
    },
    duration: {
      cell: (entry) => durationOf(entry) ?? NONE,
      cellClassName: 'tabular-nums',
    },
    person: { cell: ({ userId }) => <PersonCell id={userId} {...context} /> },
    status: {
      cell: ({ approvalStatus }) => (
        <StatusCell {...timeStatus(approvalStatus)} />
      ),
    },
    project: {
      cell: ({ projectId, projectName }) => (
        <ProjectCell id={projectId} name={projectName} />
      ),
    },
    billable: {
      cell: ({ billable }) => (billable ? 'Yes' : 'No'),
      cellClassName: 'text-fg-muted',
    },
    note: {
      cell: ({ note }) =>
        note ? <span className="block truncate">{note}</span> : NONE,
    },
  }),
  phoneRow: () => ({
    label: (entry) => `Open ${workOf(entry)}`,
    primary: workOf,
    secondary: (entry) => [
      formatDate(entry.startedAt),
      entry.projectName === workOf(entry) ? null : entry.projectName,
      timeStatus(entry.approvalStatus).label,
    ],
    meta: durationOf,
  }),
  groupValue: (entry, field) => {
    if (field === 'status') return entry.approvalStatus
    if (field === 'person') return entry.userId
    return field === 'project' ? entry.projectId : null
  },
  groupLabel: ({ projectName }, field) =>
    field === 'project' ? (projectName ?? 'Private project') : undefined,
}

type Editing =
  | { kind: 'new' }
  | { kind: 'edit' | 'copy' | 'delete'; entry: TimeEntryListRow }

/** Time people logged, with what the whole view adds up to. */
export function TimeEntriesList({
  served,
  userId,
  today,
  canEdit,
  project,
  approvalsHref,
  adding = false,
  children,
}: {
  served: ServedRows<ListPage<TimeEntryListRow>>
  /** The person looking; only they may change their time. */
  userId: string
  today: string
  canEdit: boolean
  project?: PickedRecord
  approvalsHref?: string
  /** Opens the form with the page, for links that add time. */
  adding?: boolean
  children?: ReactNode
}) {
  const [editing, setEditing] = useState<Editing | null>(
    adding && canEdit ? { kind: 'new' } : null
  )
  const close = () => setEditing(null)
  useActionCommands({ [ADD]: () => setEditing({ kind: 'new' }) })
  const actions = useMemo<PageAction[]>(
    () => [
      ...(canEdit
        ? [
            {
              id: ADD,
              kind: 'command' as const,
              command: ADD,
              label: 'Add time',
              icon: <PlusIcon aria-hidden="true" />,
              placement: 'primary' as const,
            },
          ]
        : []),
      ...(approvalsHref
        ? [
            {
              id: 'time.approvals',
              kind: 'link' as const,
              href: approvalsHref,
              label: 'Approvals',
              icon: <CheckCircle aria-hidden="true" />,
              placement: 'secondary' as const,
            },
          ]
        : []),
    ],
    [canEdit, approvalsHref]
  )
  const withActions = useMemo<ListDefinition<TimeEntryListRow>>(
    () =>
      canEdit
        ? {
            ...definition,
            rowActions: (entry) =>
              entry.userId !== userId
                ? []
                : [
                    ...(isLocked(entry)
                      ? []
                      : [
                          {
                            label: 'Edit',
                            onSelect: () => setEditing({ kind: 'edit', entry }),
                          },
                        ]),
                    {
                      label: 'Duplicate',
                      onSelect: () => setEditing({ kind: 'copy', entry }),
                    },
                    ...(isLocked(entry)
                      ? []
                      : [
                          {
                            label: 'Delete',
                            destructive: true,
                            onSelect: () =>
                              setEditing({ kind: 'delete', entry }),
                          },
                        ]),
                  ],
          }
        : definition,
    [canEdit, userId]
  )
  return (
    <>
      <ListSection
        definition={withActions}
        served={served}
        actions={actions}
        emptyAction={
          canEdit
            ? { label: 'Add time', onSelect: () => setEditing({ kind: 'new' }) }
            : undefined
        }
      >
        {children}
      </ListSection>
      {editing?.kind === 'delete' ? (
        <FormDialog
          title="Delete time entry?"
          description={`${durationOf(editing.entry) ?? ''} on ${workOf(editing.entry)} will be removed. This can’t be undone.`}
          submitLabel="Delete"
          destructive
          onClose={close}
          onSubmit={async () =>
            formResult(await timeClient.deleteEntry(editing.entry.id))
          }
        />
      ) : editing ? (
        <TimeEntryDialog
          key={
            editing.kind === 'new'
              ? 'new'
              : `${editing.kind}:${editing.entry.id}`
          }
          entry={editing.kind === 'edit' ? editing.entry : undefined}
          copyOf={editing.kind === 'copy' ? editing.entry : undefined}
          project={project}
          today={today}
          onClose={close}
        />
      ) : null}
    </>
  )
}
