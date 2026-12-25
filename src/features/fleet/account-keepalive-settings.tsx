'use client'

import { useState, type FormEvent } from 'react'
import {
  keepAliveSettingsSchema,
  type KeepAliveSettings,
} from '@876/projects/contracts'

import { Input } from '@/design-system/forms/input'
import { Label } from '@/design-system/forms/label'
import { NativeSelect } from '@/design-system/forms/native-select'
import { Switch } from '@/design-system/forms/switch'
import { ActionButton } from '@/design-system/primitives/action-button'
import { deliveryClient } from '@/lib/client/delivery'
import buckets from '../../../cli/src/daemon/buckets.json'
import { useUnsavedChanges } from '@/design-system/adaptive/form/use-unsaved-changes'

type SuggestedPing = { model: string; effort?: string }

/** The first bucket row of a harness carries the suggestion the form prefills. */
export function suggestedPingFor(harness: string | null): SuggestedPing | null {
  const row = buckets.find((entry) => entry.harness === harness)
  return row?.suggestedPing ?? null
}

/** The saved setting, with an empty model filled from the suggestion until the user saves. */
export function keepAliveForm(
  saved: KeepAliveSettings,
  suggestion: SuggestedPing | null
) {
  return {
    enabled: saved.enabled,
    policy: saved.policy,
    model: saved.model ?? suggestion?.model ?? '',
    effort: (saved.model ? saved.effort : suggestion?.effort) ?? '',
    times: saved.schedule.join(', '),
  }
}

type Form = ReturnType<typeof keepAliveForm>

export function keepAliveFromForm(form: Form) {
  return keepAliveSettingsSchema.safeParse({
    enabled: form.enabled,
    policy: form.policy,
    model: form.model.trim() || null,
    effort: form.effort.trim() || null,
    schedule: form.times.split(/[\s,]+/).filter(Boolean),
  })
}

export function AccountKeepAliveSettings({
  accountRef,
  accountName,
  harness,
}: {
  accountRef: string
  accountName: string
  harness: string | null
}) {
  const unsaved = useUnsavedChanges()
  const [form, setForm] = useState<Form | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const suggestion = suggestedPingFor(harness)

  async function load() {
    setBusy(true)
    setMessage(null)
    const result = await deliveryClient.readAccountKeepAlive(accountRef)
    setBusy(false)
    if (result.error) setMessage(result.error.message)
    else setForm(keepAliveForm(result.data.keepAlive, suggestion))
  }

  async function save(event: FormEvent) {
    event.preventDefault()
    if (!form || busy) return
    const parsed = keepAliveFromForm(form)
    if (!parsed.success) {
      setMessage(
        parsed.error.issues[0]?.path[0] === 'schedule'
          ? 'Enter times as HH:MM.'
          : 'Enter a valid model and effort.'
      )
      return
    }
    setBusy(true)
    setMessage(null)
    const result = await deliveryClient.updateAccountKeepAlive(
      accountRef,
      parsed.data
    )
    setBusy(false)
    if (result.error) {
      setMessage(result.error.message)
      return
    }
    unsaved.markClean()
    const { keepAlive, offeredModelsRecorded } = result.data
    setForm(keepAliveForm(keepAlive, null))
    setMessage(
      offeredModelsRecorded || !keepAlive.model
        ? 'Saved.'
        : 'Saved. No offered models are recorded for this account.'
    )
  }

  const set = (changes: Partial<Form>) =>
    setForm((current) => current && { ...current, ...changes })
  const id = (name: string) => `keepalive-${name}-${accountRef}`

  return (
    <details
      className="border-divider min-w-0 border-t pt-1"
      onToggle={(event) => {
        if (event.currentTarget.open && !form && !busy) void load()
      }}
    >
      <summary className="text-fg-muted text-caption cursor-pointer py-1">
        Keep-alive
      </summary>
      {form ? (
        <form
          {...unsaved.formProps}
          aria-label={`Keep-alive for ${accountName}`}
          className="flex min-w-0 flex-col gap-2 py-1"
          onSubmit={save}
        >
          {unsaved.prompt}
          <Label>
            <Switch
              size="sm"
              checked={form.enabled}
              onCheckedChange={(enabled) => set({ enabled })}
            />
            Enabled
          </Label>
          <div>
            <Label htmlFor={id('policy')}>Policy</Label>
            <NativeSelect
              id={id('policy')}
              value={form.policy}
              onChange={(event) =>
                set({ policy: event.target.value as Form['policy'] })
              }
            >
              <option value="after-reset">After reset</option>
              <option value="schedule">On a schedule</option>
              <option value="before-work">Before work</option>
            </NativeSelect>
          </div>
          <div>
            <Label htmlFor={id('model')}>Model</Label>
            <Input
              id={id('model')}
              value={form.model}
              onChange={(event) => set({ model: event.target.value })}
            />
          </div>
          <div>
            <Label htmlFor={id('effort')}>Effort</Label>
            <Input
              id={id('effort')}
              value={form.effort}
              onChange={(event) => set({ effort: event.target.value })}
            />
          </div>
          {form.policy === 'schedule' ? (
            <div>
              <Label htmlFor={id('times')}>Times</Label>
              <Input
                id={id('times')}
                placeholder="06:00, 11:00"
                value={form.times}
                onChange={(event) => set({ times: event.target.value })}
              />
            </div>
          ) : null}
          <ActionButton type="submit" size="sm" className="w-fit" busy={busy}>
            Save
          </ActionButton>
        </form>
      ) : null}
      {message ? (
        <p role="status" className="text-fg-muted text-caption py-1">
          {message}
        </p>
      ) : null}
    </details>
  )
}
