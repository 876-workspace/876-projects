'use client'

import { useState } from 'react'

import { Button } from '@/components/ui/components/button'
import { FormRow } from '@/components/ui/components/form-row'
import { Input } from '@/components/ui/components/input'
import { NativeSelect, NativeSelectOption } from '@/components/ui/components/native-select'
import { RadioGroup, RadioGroupItem } from '@/components/ui/components/radio-group'
import { Textarea } from '@/components/ui/components/textarea'

import { parseDurationToMinutes } from './duration.js'
import type { ContextOption, WorkerOption } from './shared.js'

export type TimeEntryFormMode = 'duration' | 'start-end' | 'timer' | 'daily-rate'

export type TimeEntryFormValues = {
  mode: TimeEntryFormMode
  date: string
  contextValue: string | null
  durationMinutes: number | null
  startTime: string
  endTime: string
  note: string
  workerId: string | null
  dayLength: 'full' | 'half' | null
}

export type TimeEntryFormProps = {
  initialMode?: TimeEntryFormMode
  initialDate: string
  contextOptions: readonly ContextOption[]
  workerOptions?: readonly WorkerOption[]
  canChooseWorker?: boolean
  /** Hint shown beside the day-length radio in daily-rate mode. */
  hoursPerDay?: number | null
  onSave: (values: TimeEntryFormValues) => void
  onSaveAndNew?: (values: TimeEntryFormValues) => void
  onStartTimer?: (values: TimeEntryFormValues) => void
  className?: string
}

const MODES: { value: TimeEntryFormMode; label: string }[] = [
  { value: 'duration', label: 'Duration' },
  { value: 'start-end', label: 'Start and end' },
  { value: 'timer', label: 'Timer' },
  { value: 'daily-rate', label: 'Day rate' },
]

/**
 * Single time-entry form shared by manual, timer-backed, and day-rate entry.
 * Daily-rate carries no money: it records a full/half day plus an hours hint
 * the host resolves against its own rates. Worker selection only appears when
 * the host passes `canChooseWorker`.
 */
export function TimeEntryForm({
  initialMode = 'duration',
  initialDate,
  contextOptions,
  workerOptions = [],
  canChooseWorker = false,
  hoursPerDay = null,
  onSave,
  onSaveAndNew,
  onStartTimer,
  className,
}: TimeEntryFormProps) {
  const [mode, setMode] = useState<TimeEntryFormMode>(initialMode)
  const [date, setDate] = useState(initialDate)
  const [contextValue, setContextValue] = useState('')
  const [durationInput, setDurationInput] = useState('')
  const [durationError, setDurationError] = useState<string | null>(null)
  const [startTime, setStartTime] = useState('')
  const [endTime, setEndTime] = useState('')
  const [note, setNote] = useState('')
  const [workerId, setWorkerId] = useState('')
  const [dayLength, setDayLength] = useState<'full' | 'half'>('full')

  function collect(): TimeEntryFormValues | null {
    if (mode === 'duration') {
      const minutes = parseDurationToMinutes(durationInput)
      if (minutes === null) {
        setDurationError('Enter a duration like 2:30, 2.5, or 2h 30m.')
        return null
      }
      setDurationError(null)
      return {
        mode,
        date,
        contextValue: contextValue === '' ? null : contextValue,
        durationMinutes: minutes,
        startTime: '',
        endTime: '',
        note,
        workerId: canChooseWorker && workerId !== '' ? workerId : null,
        dayLength: null,
      }
    }
    return {
      mode,
      date,
      contextValue: contextValue === '' ? null : contextValue,
      durationMinutes: null,
      startTime,
      endTime,
      note,
      workerId: canChooseWorker && workerId !== '' ? workerId : null,
      dayLength: mode === 'daily-rate' ? dayLength : null,
    }
  }

  return (
    <form
      aria-label="Log time"
      className={className}
      onSubmit={(event) => {
        event.preventDefault()
        const values = collect()
        if (values) onSave(values)
      }}
    >
      <div className="flex flex-col gap-4">
        <FormRow label="Entry type">
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Entry type">
            {MODES.map((option) => (
              <Button
                key={option.value}
                type="button"
                variant={mode === option.value ? 'default' : 'outline'}
                size="sm"
                aria-pressed={mode === option.value}
                onClick={() => setMode(option.value)}
              >
                {option.label}
              </Button>
            ))}
          </div>
        </FormRow>

        <FormRow htmlFor="time-entry-date" label="Date" required>
          <Input
            id="time-entry-date"
            type="date"
            value={date}
            onChange={(event) => setDate(event.target.value)}
          />
        </FormRow>

        <FormRow htmlFor="time-entry-context" label="Context">
          <NativeSelect
            id="time-entry-context"
            value={contextValue}
            onChange={(event) => setContextValue(event.target.value)}
          >
            <NativeSelectOption value="">No context</NativeSelectOption>
            {contextOptions.map((option) => (
              <NativeSelectOption key={option.value} value={option.value}>
                {option.group ? `${option.group} · ${option.label}` : option.label}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </FormRow>

        {mode === 'duration' ? (
          <FormRow htmlFor="time-entry-duration" label="Duration" required>
            <Input
              id="time-entry-duration"
              inputMode="decimal"
              placeholder="2:30"
              value={durationInput}
              aria-invalid={durationError !== null}
              aria-describedby={durationError ? 'time-entry-duration-error' : undefined}
              onChange={(event) => setDurationInput(event.target.value)}
            />
            {durationError ? (
              <p id="time-entry-duration-error" role="alert" className="text-destructive mt-1 text-xs">
                {durationError}
              </p>
            ) : null}
          </FormRow>
        ) : null}

        {mode === 'start-end' ? (
          <FormRow label="Start and end">
            <div className="flex items-center gap-2">
              <Input
                type="time"
                aria-label="Start time"
                value={startTime}
                onChange={(event) => setStartTime(event.target.value)}
              />
              <span aria-hidden className="text-muted-foreground text-sm">to</span>
              <Input
                type="time"
                aria-label="End time"
                value={endTime}
                onChange={(event) => setEndTime(event.target.value)}
              />
            </div>
          </FormRow>
        ) : null}

        {mode === 'daily-rate' ? (
          <FormRow label="Day length">
            <RadioGroup
              value={dayLength}
              onValueChange={(value) => setDayLength(value as 'full' | 'half')}
              className="flex items-center gap-4"
            >
              <label className="flex items-center gap-2 text-sm">
                <RadioGroupItem value="full" id="day-length-full" />
                Full day
              </label>
              <label className="flex items-center gap-2 text-sm">
                <RadioGroupItem value="half" id="day-length-half" />
                Half day
              </label>
            </RadioGroup>
            {hoursPerDay !== null ? (
              <p className="text-muted-foreground mt-1 text-xs">
                Full day counts as {hoursPerDay}h.
              </p>
            ) : null}
          </FormRow>
        ) : null}

        {canChooseWorker ? (
          <FormRow htmlFor="time-entry-worker" label="Worker">
            <NativeSelect
              id="time-entry-worker"
              value={workerId}
              onChange={(event) => setWorkerId(event.target.value)}
            >
              <NativeSelectOption value="">Select a worker</NativeSelectOption>
              {workerOptions.map((option) => (
                <NativeSelectOption key={option.value} value={option.value}>
                  {option.label}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </FormRow>
        ) : null}

        <FormRow htmlFor="time-entry-note" label="Note">
          <Textarea
            id="time-entry-note"
            rows={3}
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
        </FormRow>

        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit">Save</Button>
          {onSaveAndNew ? (
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                const values = collect()
                if (values) onSaveAndNew(values)
              }}
            >
              Save &amp; New
            </Button>
          ) : null}
          {mode === 'timer' && onStartTimer ? (
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                const values = collect()
                if (values) onStartTimer(values)
              }}
            >
              Start timer
            </Button>
          ) : null}
        </div>
      </div>
    </form>
  )
}
