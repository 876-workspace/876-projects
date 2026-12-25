'use client'

import { useEffect, useId, useState } from 'react'
import type { IssueTemplateSchedule } from '@876/projects/contracts'
import { useDraftGuard } from '@/design-system/adaptive/form/use-draft-guard'
import { FormRow } from '@/design-system/forms/form-row'
import { Input } from '@/design-system/forms/input'
import { NativeSelect } from '@/design-system/forms/native-select'
import { ActionButton } from '@/design-system/primitives/action-button'
import { Button } from '@/design-system/primitives/button'
import { request } from '@/lib/client/request'
import { Spinner } from '@/components/ui/components/spinner'

type Props = { projectId: string; templateId: string; title: string }
const reasons: Record<
  NonNullable<IssueTemplateSchedule['suspendedReason']>,
  string
> = {
  'access-revoked': 'Project access or Issue creation is no longer available.',
  'template-unavailable': 'The pinned template is no longer available.',
  'issue-rejected':
    'The Issue no longer meets the Project’s creation requirements.',
}
const utc = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'UTC',
})

export function IssueTemplateSchedules({
  projectId,
  templateId,
  title,
}: Props) {
  const id = useId()
  const [open, setOpen] = useState(false)
  const [date, setDate] = useState('')
  const [interval, setInterval] = useState<'daily' | 'weekly'>('weekly')
  const [schedules, setSchedules] = useState<IssueTemplateSchedule[]>([])
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [scheduled, setScheduled] = useState('|weekly')
  const unsaved = useDraftGuard(`${date}|${interval}` !== scheduled)
  const url = `/api/projects/${encodeURIComponent(projectId)}/issue-template-schedules/${encodeURIComponent(templateId)}`

  useEffect(() => {
    if (!open) return
    const controller = new AbortController()
    setLoading(true)
    setError('')
    void request<IssueTemplateSchedule[]>(url, { signal: controller.signal })
      .then((result) => {
        if (controller.signal.aborted) return
        if (result.error) setError(result.error.message)
        else setSchedules(result.data ?? [])
        setLoading(false)
      })
      .catch(() => {
        if (controller.signal.aborted) return
        setLoading(false)
        setError('Schedules could not be loaded.')
      })
    return () => controller.abort()
  }, [open, url])

  async function create() {
    const firstRunAt = Math.floor(Date.parse(`${date}Z`) / 1000)
    if (
      !title.trim() ||
      !Number.isFinite(firstRunAt) ||
      firstRunAt <= Date.now() / 1000
    ) {
      setError('Enter an Issue title and a future first run in UTC.')
      return
    }
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const result = await request<IssueTemplateSchedule>(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ title: title.trim(), interval, firstRunAt }),
      })
      if (result.error || !result.data) {
        setError(result.error?.message ?? 'The schedule could not be created.')
        return
      }
      const created = result.data
      setSchedules((items) => [...items, created])
      setScheduled(`${date}|${interval}`)
      setNotice('Schedule created. No Issue was created now.')
    } catch {
      setError('The schedule could not be created.')
    } finally {
      setBusy(false)
    }
  }

  async function pause(scheduleId: string) {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const result = await request<{ paused: true }>(url, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ scheduleId }),
      })
      if (result.error || !result.data) {
        setError(result.error?.message ?? 'The schedule could not be paused.')
        return
      }
      setSchedules((items) =>
        items.map((item) =>
          item.id === scheduleId
            ? { ...item, status: 'paused', suspendedReason: null }
            : item
        )
      )
      setNotice('Schedule paused. Existing Issues were not changed.')
    } catch {
      setError('The schedule could not be paused.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="space-y-3" aria-label="Recurring Issue">
      {unsaved.prompt}
      <Button
        type="button"
        variant="outline"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {open ? 'Hide recurring Issue schedules' : 'Repeat from this template'}
      </Button>
      {open && (
        <>
          <p className="text-fg-muted text-caption">
            Each occurrence uses the Issue title above and the selected
            template’s current saved version, not other edits on this form.
          </p>
          <FormRow label="First run (UTC)" htmlFor={`${id}-first`}>
            <Input
              id={`${id}-first`}
              type="datetime-local"
              value={date}
              onChange={(event) => setDate(event.target.value)}
            />
          </FormRow>
          <FormRow label="Repeat every" htmlFor={`${id}-interval`}>
            <NativeSelect
              id={`${id}-interval`}
              value={interval}
              onChange={(event) =>
                setInterval(event.target.value === 'daily' ? 'daily' : 'weekly')
              }
            >
              <option value="daily">Day</option>
              <option value="weekly">Week</option>
            </NativeSelect>
          </FormRow>
          <ActionButton
            type="button"
            busy={busy}
            disabled={loading}
            onClick={create}
          >
            Create schedule
          </ActionButton>
          {loading && (
            <p>
              <Spinner aria-label="Loading schedules" />
            </p>
          )}
          {notice && <p role="status">{notice}</p>}
          {error && <p role="alert">{error}</p>}
          {schedules.length > 0 && (
            <ul aria-label="Your schedules" className="space-y-2">
              {schedules.map((item) => (
                <li key={item.id} className="flex flex-wrap items-center gap-2">
                  <span>
                    {item.title} ·{' '}
                    {item.interval === 'daily' ? 'Daily' : 'Weekly'} · v
                    {item.templateVersion}
                  </span>
                  {item.status === 'active' ? (
                    <>
                      <span>Next: {utc.format(item.nextRunAt * 1000)} UTC</span>
                      <ActionButton
                        type="button"
                        variant="outline"
                        busy={busy}
                        aria-label={`Pause ${item.title}`}
                        onClick={() => pause(item.id)}
                      >
                        Pause
                      </ActionButton>
                    </>
                  ) : (
                    <span>
                      Paused
                      {item.suspendedReason
                        ? `: ${reasons[item.suspendedReason]}`
                        : ''}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  )
}
