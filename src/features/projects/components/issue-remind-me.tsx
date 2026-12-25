'use client'

import type { Reminder } from '@876/projects/contracts'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { remindersClient } from '@/lib/client/reminders'
import {
  reminderQuickTime,
  type ReminderQuickOption,
} from '@/features/projects/reminder-quick-times'
import { ActionButton } from '@/design-system/primitives/action-button'

export function IssueRemindMe({
  issueId,
  reminders,
}: {
  issueId: string
  reminders: readonly Reminder[]
}) {
  const router = useRouter()
  const [items, setItems] = useState(reminders)
  const [custom, setCustom] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [renderedAt] = useState(() => Date.now())
  const upcoming = items
    .filter(
      (item) =>
        item.active &&
        item.remindAt !== null &&
        item.remindAt > renderedAt / 1000
    )
    .sort((a, b) => (a.remindAt ?? 0) - (b.remindAt ?? 0))[0]

  async function create(remindAt: number) {
    if (remindAt <= renderedAt / 1000) {
      setError('Choose a future time.')
      return
    }
    setBusy(true)
    setError('')
    const result = await remindersClient.create({ issueId, remindAt })
    setBusy(false)
    if (result.error || !result.data) {
      setError(result.error?.message ?? 'Reminder could not be saved.')
      return
    }
    setItems((current) => [...current, result.data as Reminder])
    router.refresh()
  }

  async function remove() {
    setBusy(true)
    setError('')
    const results = await Promise.all(
      items.map((item) => remindersClient.delete(item.id))
    )
    setBusy(false)
    const failed = results.find((result) => result.error)
    if (failed?.error) {
      setError(failed.error.message)
      return
    }
    setItems([])
    router.refresh()
  }

  const options: { key: ReminderQuickOption; label: string }[] = [
    { key: 'later-today', label: 'Later today' },
    { key: 'tomorrow', label: 'Tomorrow 9:00' },
    { key: 'next-week', label: 'Next week' },
  ]
  return (
    <details className="relative inline-block text-left">
      <summary className="text-fg-muted hover:text-fg border-line inline-flex min-h-8 cursor-pointer items-center rounded-lg border px-2 text-xs">
        {upcoming
          ? `Reminder · ${new Date(upcoming.remindAt! * 1000).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' })}`
          : 'Remind me'}
      </summary>
      <div className="bg-raised border-line absolute right-0 z-30 mt-1 w-56 space-y-1 rounded-xl border p-2 shadow-lg">
        {options.map((option) => (
          <ActionButton
            variant={null}
            size={null}
            busy={busy}
            key={option.key}
            type="button"

            onClick={() =>
              void create(reminderQuickTime(option.key, new Date()))
            }
            className="text-fg hover:bg-filled block w-full rounded-lg px-2 py-1.5 text-left text-xs"
          >
            {option.label}
          </ActionButton>
        ))}
        <label
          className="text-fg-muted block px-2 pt-1 text-xs"
          htmlFor="issue-reminder-custom"
        >
          Custom date and time
        </label>
        <input
          id="issue-reminder-custom"
          aria-label="Custom date and time"
          type="datetime-local"
          value={custom}
          onChange={(event) => setCustom(event.target.value)}
          className="border-line w-full rounded-lg border p-1 text-xs"
        />
        <ActionButton
          type="button"
          size="sm"
          busy={busy}
          disabled={!custom}
          onClick={() =>
            void create(Math.floor(new Date(custom).getTime() / 1000))
          }
        >
          Set reminder
        </ActionButton>
        {items.length > 0 ? (
          <ActionButton
            variant={null}
            size={null}
            busy={busy}
            type="button"

            onClick={() => void remove()}
            className="text-bad block w-full px-2 py-1.5 text-left text-xs"
          >
            Remove reminder
          </ActionButton>
        ) : null}
        {error ? (
          <p role="alert" className="text-bad px-2 text-xs">
            {error}
          </p>
        ) : null}
      </div>
    </details>
  )
}
