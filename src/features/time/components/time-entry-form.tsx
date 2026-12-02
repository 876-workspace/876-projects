'use client'

import type { TimeEntry } from '@876/projects/shared/time/index'
import { useRouter } from 'next/navigation'
import { useState, type FormEvent } from 'react'

import { timeClient } from '@/lib/client/time'

import {
  entryDateValue,
  entryTimeValue,
  entryTimestamps,
} from './time-entry-input.js'
import { timeEntryProjectId } from './time-entry-rows.js'
import type { TimeEntryProjectOption } from '@/types/time'
import { Callout } from '@/design-system/data/callout'
import { FormRow } from '@/design-system/forms/form-row'
import { NativeSelect } from '@/design-system/forms/native-select'
import { Input } from '@/design-system/forms/input'
import { Button } from '@/design-system/primitives/button'

type Props = {
  projects: readonly TimeEntryProjectOption[]
  defaultDate: string
  closeHref: string
  projectId?: string | null
  entry?: TimeEntry | null
}

const RANGE_ERRORS: Record<'incomplete' | 'range', string> = {
  incomplete: 'Enter a date, a start time, and an end time.',
  range: 'Enter an end time after the start time.',
}

export function TimeEntryForm({
  projects,
  defaultDate,
  closeHref,
  projectId = null,
  entry = null,
}: Props) {
  const router = useRouter()
  const editing = entry !== null
  const initialProjectId = entry
    ? timeEntryProjectId(entry)
    : (projectId ?? projects[0]?.id ?? '')
  const [selectedProjectId, setSelectedProjectId] = useState(
    projectId ?? initialProjectId
  )
  const [date, setDate] = useState(
    entry && entry.startedAt !== null
      ? entryDateValue(entry.startedAt)
      : defaultDate
  )
  const [start, setStart] = useState(
    entry && entry.startedAt !== null ? entryTimeValue(entry.startedAt) : ''
  )
  const [end, setEnd] = useState(
    entry && entry.endedAt !== null ? entryTimeValue(entry.endedAt) : ''
  )
  const [note, setNote] = useState(entry?.note ?? '')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<{ code?: string; message: string } | null>(
    null
  )

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return

    const timestamps = entryTimestamps(date, start, end)
    if (!timestamps.ok) {
      setError({
        code: `projects/time-entry-${timestamps.reason}`,
        message: RANGE_ERRORS[timestamps.reason],
      })
      return
    }

    if (!selectedProjectId) {
      setError({
        code: 'projects/time-entry-project-required',
        message: 'Choose a project to log against.',
      })
      return
    }

    setPending(true)
    setError(null)
    const body = {
      startedAt: timestamps.startedAt,
      endedAt: timestamps.endedAt,
      note: note.trim() ? note.trim() : null,
    }
    const result = editing
      ? await timeClient.updateEntry(entry.id, {
          ...body,
          projectId: selectedProjectId,
        })
      : await timeClient.createEntry({ ...body, projectId: selectedProjectId })
    setPending(false)

    if (result.error || !result.data) {
      setError(
        result.error ?? {
          code: 'projects/time-entry-save-failed',
          message: 'The entry could not be saved.',
        }
      )
      return
    }

    if (editing) {
      router.replace(closeHref)
      return
    }

    setStart('')
    setEnd('')
    setNote('')
    router.refresh()
  }

  return (
    <section
      aria-label={editing ? 'Edit time entry' : 'Add time entry'}
      className="min-w-0"
    >
      <h2 className="text-fg text-small mb-3 font-medium">
        {editing ? 'Edit entry' : 'Add entry'}
      </h2>
      {error ? (
        <Callout
          tone="negative"
          role="alert"
          label={
            editing ? 'The entry was not saved' : 'The entry was not logged'
          }
        >
          {error.message}
        </Callout>
      ) : null}
      <form onSubmit={submit} className="mt-3 flex flex-col gap-4">
        {projectId ? null : (
          <FormRow label="Project" htmlFor="time-entry-project" required>
            <NativeSelect
              id="time-entry-project"
              value={selectedProjectId}
              onChange={(event) => setSelectedProjectId(event.target.value)}
              className="w-full"
            >
              {projects.map((project) => (
                <option key={project.id} value={project.id}>
                  {project.name}
                </option>
              ))}
            </NativeSelect>
          </FormRow>
        )}
        <FormRow label="Date" htmlFor="time-entry-date" required>
          <Input
            id="time-entry-date"
            type="date"
            value={date}
            onChange={(event) => setDate(event.target.value)}
          />
        </FormRow>
        <FormRow label="Start" htmlFor="time-entry-start" required>
          <Input
            id="time-entry-start"
            type="time"
            value={start}
            onChange={(event) => setStart(event.target.value)}
          />
        </FormRow>
        <FormRow label="End" htmlFor="time-entry-end" required>
          <Input
            id="time-entry-end"
            type="time"
            value={end}
            onChange={(event) => setEnd(event.target.value)}
          />
        </FormRow>
        <FormRow label="Note" htmlFor="time-entry-note">
          <Input
            id="time-entry-note"
            value={note}
            maxLength={10000}
            onChange={(event) => setNote(event.target.value)}
          />
        </FormRow>
        <div className="flex items-center gap-2 pt-1">
          {editing ? (
            <Button
              type="button"
              variant="secondary"
              disabled={pending}
              onClick={() => router.replace(closeHref)}
            >
              Cancel
            </Button>
          ) : null}
          <Button type="submit" disabled={pending}>
            {pending ? 'Saving…' : editing ? 'Save changes' : 'Add'}
          </Button>
        </div>
      </form>
    </section>
  )
}
