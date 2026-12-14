'use client'

import { useEffect, useRef, useState } from 'react'
import {
  issueAutoCloseInputSchema,
  type IssueAutoCloseInput,
  type IssueAutoClosePolicy,
  type IssueAutoClosePreview,
  type IssueAutoCloseSettings,
} from '@876/projects/contracts'
import { Button } from '@/design-system/primitives/button'
import { Input } from '@/design-system/forms/input'
import { NativeSelect } from '@/design-system/forms/native-select'
import { request } from '@/lib/client/request'

export function TeamIssueAutoClose({ teamId }: { teamId: string }) {
  const route = `/api/teams/${encodeURIComponent(teamId)}/issue-auto-close`
  const [settings, setSettings] = useState<IssueAutoCloseSettings | null>(null)
  const [days, setDays] = useState('90')
  const [eligible, setEligible] = useState<string[]>([])
  const [destination, setDestination] = useState('')
  const [preview, setPreview] = useState<IssueAutoClosePreview | null>(null)
  const [working, setWorking] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const busy = useRef(false)
  const input = issueAutoCloseInputSchema.safeParse({
    days: Number(days),
    eligibleStateIds: eligible,
    destinationStateId: destination,
  })

  useEffect(() => {
    const controller = new AbortController()
    void request<IssueAutoCloseSettings>(route, { signal: controller.signal })
      .then(({ data, error }) => {
        if (controller.signal.aborted) return
        if (!data)
          return setError(error?.message ?? 'Could not load automatic closure.')
        setSettings(data)
        if (data.policy) {
          setDays(String(data.policy.days))
          setEligible(
            data.policy.eligibleStateIds.filter((id) =>
              data.states.some((state) => state.id === id && !state.closed)
            )
          )
          setDestination(
            data.states.some(
              (state) =>
                state.id === data.policy?.destinationStateId && state.closed
            )
              ? data.policy.destinationStateId
              : ''
          )
        }
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setError('Could not load automatic closure.')
      })
    return () => controller.abort()
  }, [route])

  async function review() {
    if (busy.current || !input.success) return
    busy.current = true
    setWorking(true)
    setError('')
    setMessage('')
    setPreview(null)
    try {
      const result = await request<IssueAutoClosePreview>(route, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(input.data),
      })
      if (!result.data)
        setError(result.error?.message ?? 'Could not preview closure.')
      else setPreview(result.data)
    } catch {
      setError('Could not preview closure.')
    } finally {
      busy.current = false
      setWorking(false)
    }
  }

  async function save(policy: IssueAutoCloseInput | null) {
    if (busy.current || !settings || (policy && !preview)) return
    busy.current = true
    setWorking(true)
    setError('')
    setMessage('')
    try {
      const result = await request<IssueAutoClosePolicy>(route, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          expectedRevision: settings.revision,
          policy,
          previewCount: policy ? preview?.eligible : null,
        }),
      })
      if (!result.data)
        setError(result.error?.message ?? 'Could not save automatic closure.')
      else {
        setSettings({ ...settings, ...result.data })
        setMessage(
          policy
            ? 'Automatic closure policy saved.'
            : 'Automatic closure turned off.'
        )
      }
      setPreview(null)
    } catch {
      setError('Could not save automatic closure.')
    } finally {
      busy.current = false
      setWorking(false)
    }
  }

  return (
    <section aria-label="Stale Issue closure" className="max-w-2xl space-y-3">
      <h2 className="text-heading font-semibold">Stale Issue closure</h2>
      <p className="text-small text-fg-muted">
        Close eligible inactive Issues without deleting them. Protects open
        cycles, unfinished and private projects, future due dates, open child
        work and ongoing customer change orders.
      </p>
      {error ? <p role="alert">{error}</p> : null}
      {message ? <p role="status">{message}</p> : null}
      {settings ? (
        <>
          <p className="text-small">
            {settings.policy
              ? `Automatic closure is on after ${settings.policy.days} inactive days.`
              : 'Automatic closure is off.'}
          </p>
          <label className="text-small grid max-w-48 gap-1">
            Inactive days
            <Input
              type="number"
              min={14}
              max={730}
              value={days}
              disabled={working}
              onChange={(event) => {
                setDays(event.target.value)
                setPreview(null)
              }}
            />
          </label>
          <fieldset className="text-small grid gap-1" disabled={working}>
            <legend>Eligible open statuses</legend>
            {settings.states
              .filter((state) => !state.closed)
              .map((state) => (
                <label key={state.id} className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={eligible.includes(state.id)}
                    onChange={(event) => {
                      const on = event.target.checked
                      setEligible((current) =>
                        on
                          ? [...current, state.id]
                          : current.filter((id) => id !== state.id)
                      )
                      setPreview(null)
                    }}
                  />
                  {state.name}
                </label>
              ))}
          </fieldset>
          <label className="text-small grid max-w-sm gap-1">
            Closed destination
            <NativeSelect
              value={destination}
              disabled={working}
              onChange={(event) => {
                setDestination(event.target.value)
                setPreview(null)
              }}
            >
              <option value="">Select a closed status</option>
              {settings.states
                .filter((state) => state.closed)
                .map((state) => (
                  <option key={state.id} value={state.id}>
                    {state.name}
                  </option>
                ))}
            </NativeSelect>
          </label>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={working || !input.success}
              onClick={review}
            >
              Preview stale Issues
            </Button>
            {preview && input.success ? (
              <Button
                type="button"
                disabled={working}
                onClick={() => save(input.data)}
              >
                {settings.policy
                  ? 'Save closure policy'
                  : 'Enable automatic closure'}
              </Button>
            ) : null}
            {settings.policy ? (
              <Button
                type="button"
                variant="ghost"
                disabled={working}
                onClick={() => save(null)}
              >
                Turn off
              </Button>
            ) : null}
          </div>
          {preview ? (
            <div role="status">
              <p>
                {preview.eligible}{' '}
                {preview.eligible === 1 ? 'Issue is' : 'Issues are'} eligible.
                Each is checked again before closing.
              </p>
              {preview.sample.length ? (
                <p>
                  Examples:{' '}
                  {preview.sample.map((item) => item.identifier).join(', ')}
                </p>
              ) : null}
            </div>
          ) : null}
        </>
      ) : !error ? (
        <p role="status">Loading automatic closure…</p>
      ) : null}
    </section>
  )
}
