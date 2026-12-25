'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import type { TimesheetListRow } from '@876/projects/contracts'

import { Textarea } from '@/design-system/forms/textarea'
import { formatDate } from '@/features/projects/format-date'
import { formatMinutesToHMM } from '@/features/time/ui/duration'
import {
  formatTimePeriod,
  personTimeHref,
} from '@/features/time/components/time-period'
import { timeClient } from '@/lib/client/time'
import { personLabel, type PersonLabels } from '@/lib/people/display'
import type { ServedRows } from '@/lib/views/view-list-request'

import { FormDialog, formResult, formText } from './form-dialog'
import { FormField } from './form-field'
import { DateCell, NONE, PersonCell, StatusCell } from './list-cells'
import { useListContext } from './list-context'
import { ListSection } from './list-section'
import type { ListDefinition, ListPage } from './list-types'
import { timeStatus } from './time-status'

const periodOf = ({ periodStart, periodEnd }: TimesheetListRow) =>
  formatTimePeriod({ from: periodStart, to: periodEnd })
const nameOf = (people: PersonLabels, { userId }: TimesheetListRow) =>
  personLabel(people, userId, 'Someone')
/** The entries of the timesheet's person in its period. */
const entriesHref = ({ userId, periodStart, periodEnd }: TimesheetListRow) =>
  personTimeHref(userId, { from: periodStart, to: periodEnd })

const definition: ListDefinition<TimesheetListRow> = {
  copy: {
    section: 'Timesheets',
    noun: 'timesheets',
    empty: {
      title: 'No timesheets yet',
      description: 'Timesheets that people submit show here.',
    },
    noResults: { title: 'No timesheets match' },
    error: { title: 'Timesheets could not be loaded' },
  },
  searchPlaceholder: 'Search timesheet notes…',
  href: entriesHref,
  columns: (context) => ({
    timesheet: {
      cell: ({ userId }) => <PersonCell id={userId} {...context} />,
    },
    period: { cell: periodOf, cellClassName: 'tabular-nums' },
    hours: {
      cell: ({ totals }) => formatMinutesToHMM(totals.totalMinutes),
      cellClassName: 'tabular-nums',
    },
    billable: {
      cell: ({ totals }) => formatMinutesToHMM(totals.billableMinutes),
      cellClassName: 'text-fg-muted tabular-nums',
    },
    status: { cell: ({ status }) => <StatusCell {...timeStatus(status)} /> },
    submitted: {
      cell: ({ submittedAt }) => <DateCell value={submittedAt} />,
      cellClassName: 'text-fg-muted tabular-nums',
    },
    decidedBy: {
      cell: ({ decidedBy }) => <PersonCell id={decidedBy} {...context} />,
    },
    decided: {
      cell: ({ decidedAt }) => <DateCell value={decidedAt} />,
      cellClassName: 'text-fg-muted tabular-nums',
    },
    note: {
      cell: ({ note }) =>
        note ? <span className="block truncate">{note}</span> : NONE,
    },
  }),
  phoneRow: ({ people }) => ({
    label: (sheet) => `Open the time of ${nameOf(people, sheet)}`,
    primary: (sheet) => nameOf(people, sheet),
    secondary: (sheet) => [
      periodOf(sheet),
      `${formatMinutesToHMM(sheet.totals.totalMinutes)} hours`,
      timeStatus(sheet.status).label,
    ],
    meta: ({ submittedAt }) =>
      submittedAt === null ? null : formatDate(submittedAt),
  }),
  groupValue: (sheet, field) => {
    if (field === 'status') return sheet.status
    return field === 'person' ? sheet.userId : null
  },
}

/** Timesheets of the organization, to approve or send back. */
export function TimesheetsList({
  served,
  userId,
}: {
  served: ServedRows<ListPage<TimesheetListRow>>
  /** The person looking, who can't decide on their own time. */
  userId: string
}) {
  const router = useRouter()
  const { people } = useListContext()
  const [rejecting, setRejecting] = useState<TimesheetListRow | null>(null)
  const withActions = useMemo<ListDefinition<TimesheetListRow>>(() => {
    const canDecide = (sheet: TimesheetListRow) =>
      sheet.status === 'submitted' && sheet.userId !== userId
    const approve = async (sheets: TimesheetListRow[]) => {
      const results = await Promise.all(
        sheets.map(({ id }) => timeClient.approveTimesheet(id))
      )
      const failed = results.filter(({ error }) => error)
      if (failed.length > 0)
        toast.error(
          sheets.length === 1
            ? 'The timesheet was not approved'
            : `${failed.length} of ${sheets.length} timesheets were not approved`,
          { description: failed[0]!.error!.message }
        )
      router.refresh()
    }
    return {
      ...definition,
      rowActions: (sheet) =>
        canDecide(sheet)
          ? [
              { label: 'Approve', onSelect: () => void approve([sheet]) },
              {
                label: 'Reject…',
                destructive: true,
                onSelect: () => setRejecting(sheet),
              },
            ]
          : [],
      bulkActions: [
        {
          id: 'timesheets.approve',
          label: 'Approve',
          eligible: canDecide,
          async onSelect(sheets, clear) {
            await approve(sheets)
            clear()
          },
        },
      ],
    }
  }, [router, userId])
  return (
    <>
      <ListSection definition={withActions} served={served} />
      {rejecting ? (
        <FormDialog
          key={rejecting.id}
          title="Reject timesheet"
          description={`${nameOf(people, rejecting)}, ${periodOf(rejecting)}`}
          submitLabel="Reject"
          destructive
          onClose={() => setRejecting(null)}
          onSubmit={async (form) => {
            const reason = formText(form, 'reason')
            return reason
              ? formResult(
                  await timeClient.rejectTimesheet(rejecting.id, reason)
                )
              : { ok: false, message: 'Say what has to change.' }
          }}
        >
          <FormField label="Reason" htmlFor="timesheet-reason" required>
            <Textarea id="timesheet-reason" name="reason" rows={3} autoFocus />
          </FormField>
        </FormDialog>
      ) : null}
    </>
  )
}
