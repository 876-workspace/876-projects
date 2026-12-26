'use client'

import type { Reminder } from '@876/projects/contracts'
import { XIcon } from '@/components/ui/icons'
import { useRouter } from 'next/navigation'
import { useId, useState } from 'react'

import { describeRecurrence } from '@/features/projects/event-input'
import {
  formatReminderTiming,
  reminderTargetInput,
} from '@/features/projects/reminder-timing'
import { remindersClient } from '@/lib/client/reminders'
import type { ReminderTarget } from '@/types/events'
import { useDraftGuard } from '@/design-system/adaptive/form/use-draft-guard'
import { Callout } from '@/design-system/data/callout'
import { Label } from '@/design-system/forms/label'
import { Input } from '@/design-system/forms/input'
import { NativeSelect } from '@/design-system/forms/native-select'
import { ActionButton } from '@/design-system/primitives/action-button'

const UNIT_MINUTES = { minutes: 1, hours: 60, days: 1_440 } as const
type Unit = keyof typeof UNIT_MINUTES

type Props = {
  target: ReminderTarget
  /** Only the caller's own reminders are passed in — the API scopes them. */
  reminders: readonly Reminder[]
  /** The date an offset counts back from, named for the reader. */
  base?: string
  loadError?: { code: string; message: string } | null
  canEdit?: boolean
}

/**
 * Reminders for one record: intent the user wrote down, listed with when it is
 * due. Nothing here promises delivery — there is no scheduler behind it yet.
 */
export function RemindersPanel({
  target,
  reminders,
  base = 'the due date',
  loadError = null,
  canEdit = true,
}: Props) {
  const router = useRouter()
  const id = useId()
  const [amount, setAmount] = useState('2')
  const [unit, setUnit] = useState<Unit>('hours')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<{ code: string; message: string } | null>(
    null
  )

  const [added, setAdded] = useState('2|hours')
  const unsaved = useDraftGuard(`${amount}|${unit}` !== added)

  async function addReminder() {
    if (pending) return

    const value = Number(amount)
    if (!Number.isFinite(value) || value <= 0) {
      setError({
        code: 'projects/reminder-invalid-offset',
        message: `Enter how long before ${base}.`,
      })
      return
    }

    setPending(true)
    setError(null)
    const result = await remindersClient.create({
      ...reminderTargetInput(target),
      offsetMinutesBeforeDue: Math.round(value * UNIT_MINUTES[unit]),
    })
    setPending(false)
    if (result.error) {
      setError(result.error)
      return
    }
    setAdded(`${amount}|${unit}`)
    router.refresh()
  }

  async function removeReminder(reminderId: string) {
    if (pending) return
    setPending(true)
    setError(null)
    const result = await remindersClient.delete(reminderId)
    setPending(false)
    if (result.error) {
      setError(result.error)
      return
    }
    router.refresh()
  }

  return (
    <div className="space-y-3">
      {unsaved.prompt}
      {error ? (
        <Callout
          tone="negative"
          role="alert"
          label="The reminder was not saved"
        >
          {error.message}
        </Callout>
      ) : null}
      {!error && loadError ? (
        <p role="alert" className="text-bad text-xs">
          Couldn&apos;t load reminders.{' '}
          <button
            type="button"
            onClick={() => router.refresh()}
            className="cursor-pointer font-medium underline underline-offset-2"
          >
            Retry
          </button>
        </p>
      ) : null}

      {!loadError && reminders.length === 0 ? (
        <p className="text-fg-muted text-small">No reminders.</p>
      ) : !loadError ? (
        <ul aria-label="Reminders" className="space-y-2">
          {reminders.map((reminder) => (
            <li
              key={reminder.id}
              className="text-small flex flex-wrap items-center justify-between gap-3"
            >
              <span className="flex min-w-0 flex-col">
                <span className="text-fg">
                  {formatReminderTiming(reminder, base)}
                </span>
                {describeRecurrence(reminder.recurrence) ? (
                  <span className="text-fg-muted text-xs">
                    {describeRecurrence(reminder.recurrence)}
                  </span>
                ) : null}
              </span>
              {canEdit ? (
                <button
                  type="button"
                  aria-label={`Remove reminder: ${formatReminderTiming(reminder, base)}`}
                  onClick={() => void removeReminder(reminder.id)}
                  disabled={pending}
                  className="focus-visible:outline-info text-fg-muted hover:text-fg hover:bg-fg/[0.06] inline-flex size-7 cursor-pointer items-center justify-center rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50"
                >
                  <XIcon aria-hidden="true" className="size-3.5" />
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}

      {canEdit ? (
        <details className="border-line border-t pt-3">
          <summary className="text-fg-muted hover:text-fg text-small cursor-pointer py-1 font-medium">
            ＋ Add reminder
          </summary>
          <div className="space-y-3 pt-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor={`reminder-amount-${id}`}>Before</Label>
                <Input
                  id={`reminder-amount-${id}`}
                  type="number"
                  min={1}
                  step={1}
                  value={amount}
                  onChange={(event) => setAmount(event.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor={`reminder-unit-${id}`}>Unit</Label>
                <NativeSelect
                  id={`reminder-unit-${id}`}
                  value={unit}
                  onChange={(event) => setUnit(event.target.value as Unit)}
                  className="w-full"
                >
                  <option value="minutes">Minutes</option>
                  <option value="hours">Hours</option>
                  <option value="days">Days</option>
                </NativeSelect>
              </div>
            </div>
            <ActionButton
              type="button"
              onClick={() => void addReminder()}
              busy={pending}
              className="w-full"
            >
              Add reminder
            </ActionButton>
          </div>
        </details>
      ) : null}
    </div>
  )
}
