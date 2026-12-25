'use client'

import type { TimeEntryListRow } from '@876/projects/contracts'

import { Input } from '@/design-system/forms/input'
import {
  entryDateValue,
  entryTimestamps,
  entryTimeValue,
} from '@/features/time/components/time-entry-input'
import { timeClient } from '@/lib/client/time'

import { FormDialog, formResult, formText } from './form-dialog'
import { FormField } from './form-field'
import { RecordPicker, type PickedRecord } from './record-picker'

const RANGE_ERRORS = {
  incomplete: 'Enter a date, a start time and an end time.',
  range: 'Enter an end time after the start time.',
} as const

/** Adds time, or changes an entry; `copyOf` starts a new one from another. */
export function TimeEntryDialog({
  entry,
  copyOf,
  project,
  today,
  onClose,
}: {
  entry?: TimeEntryListRow
  copyOf?: TimeEntryListRow
  /** The project the list belongs to, which then can't be changed. */
  project?: PickedRecord
  /** The server's day, `YYYY-MM-DD`. */
  today: string
  onClose: () => void
}) {
  const from = entry ?? copyOf
  const known =
    project ??
    (from?.projectName
      ? { value: from.projectId, label: from.projectName }
      : null)
  return (
    <FormDialog
      title={entry ? 'Edit time' : 'Add time'}
      submitLabel={entry ? 'Save' : 'Add'}
      onClose={onClose}
      onSubmit={async (form) => {
        const projectId = project?.value ?? formText(form, 'projectId')
        if (!projectId)
          return { ok: false, message: 'Choose a project to log time to.' }
        const times = entryTimestamps(
          formText(form, 'date') ?? '',
          formText(form, 'start') ?? '',
          formText(form, 'end') ?? ''
        )
        if (!times.ok) return { ok: false, message: RANGE_ERRORS[times.reason] }
        const input = {
          projectId,
          startedAt: times.startedAt,
          endedAt: times.endedAt,
          note: formText(form, 'note') ?? null,
        }
        return formResult(
          entry
            ? await timeClient.updateEntry(entry.id, input)
            : await timeClient.createEntry({
                ...input,
                // Another project's copy would not have this Issue.
                ...(copyOf?.issueId && projectId === copyOf.projectId
                  ? { issueId: copyOf.issueId }
                  : {}),
              })
        )
      }}
    >
      {project ? null : (
        <FormField label="Project" htmlFor="time-project" required>
          <RecordPicker
            id="time-project"
            name="projectId"
            label="Project"
            record="project"
            defaultValue={known}
          />
        </FormField>
      )}
      <div className="grid gap-4 sm:grid-cols-3">
        <FormField label="Date" htmlFor="time-date" required>
          <Input
            id="time-date"
            name="date"
            type="date"
            required
            defaultValue={from ? entryDateValue(from.startedAt) : today}
          />
        </FormField>
        <FormField label="Start (UTC)" htmlFor="time-start" required>
          <Input
            id="time-start"
            name="start"
            type="time"
            required
            defaultValue={from ? entryTimeValue(from.startedAt) : ''}
          />
        </FormField>
        <FormField label="End (UTC)" htmlFor="time-end" required>
          <Input
            id="time-end"
            name="end"
            type="time"
            required
            defaultValue={from ? entryTimeValue(from.endedAt) : ''}
          />
        </FormField>
      </div>
      <FormField label="Note" htmlFor="time-note">
        <Input
          id="time-note"
          name="note"
          maxLength={10_000}
          defaultValue={from?.note ?? ''}
        />
      </FormField>
    </FormDialog>
  )
}
