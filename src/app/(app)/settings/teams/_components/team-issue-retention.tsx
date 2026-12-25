'use client'

import { useEffect, useRef, useState } from 'react'
import {
  issueRetentionWindowSchema,
  type IssueRetentionPolicy,
  type IssueRetentionPreview,
} from '@876/projects/contracts'
import { ActionButton } from '@/design-system/primitives/action-button'
import { Input } from '@/design-system/forms/input'
import { request } from '@/lib/client/request'
import { Spinner } from '@/components/ui/components/spinner'

export function TeamIssueRetention({ teamId }: { teamId: string }) {
  const route = `/api/teams/${encodeURIComponent(teamId)}/issue-retention`
  const [policy, setPolicy] = useState<IssueRetentionPolicy | null>(null)
  const [days, setDays] = useState('90')
  const [preview, setPreview] = useState<IssueRetentionPreview | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [working, setWorking] = useState(false)
  const busy = useRef(false)
  const result = issueRetentionWindowSchema.safeParse(Number(days))

  useEffect(() => {
    const controller = new AbortController()
    void request<IssueRetentionPolicy>(route, { signal: controller.signal })
      .then((result) => {
        if (controller.signal.aborted) return
        if (!result.data)
          return setError(
            result.error?.message ?? 'Could not load retention policy.'
          )
        setPolicy(result.data)
        if (result.data.days != null) setDays(String(result.data.days))
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setError('Could not load retention policy.')
      })
    return () => controller.abort()
  }, [route])

  async function review() {
    if (!result.success || busy.current) return
    busy.current = true
    setWorking(true)
    setError('')
    setNotice('')
    setPreview(null)
    try {
      const response = await request<IssueRetentionPreview>(route, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ days: result.data }),
      })
      if (!response.data)
        setError(response.error?.message ?? 'Could not preview retention.')
      else setPreview(response.data)
    } catch {
      setError('Could not preview retention.')
    } finally {
      busy.current = false
      setWorking(false)
    }
  }

  async function save(next: number | null) {
    if (busy.current || !policy || (next !== null && preview?.days !== next))
      return
    busy.current = true
    setWorking(true)
    setError('')
    setNotice('')
    try {
      const response = await request<IssueRetentionPolicy>(route, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          days: next,
          expectedDays: policy.days,
          previewCount: next === null ? null : preview?.eligible,
        }),
      })
      if (!response.data)
        setError(response.error?.message ?? 'Could not save retention policy.')
      else {
        setPolicy(response.data)
        setNotice(
          next === null
            ? 'Automatic archiving is off.'
            : 'Retention policy saved.'
        )
      }
      setPreview(null)
    } catch {
      setError('Could not save retention policy.')
    } finally {
      busy.current = false
      setWorking(false)
    }
  }

  return (
    <section
      aria-label="Closed Issue retention"
      className="max-w-2xl space-y-3"
    >
      <h2 className="text-heading font-semibold">Closed Issue retention</h2>
      <p className="text-small text-fg-muted">
        Archive completed and canceled Issues after their last activity. Issues
        in an open cycle are protected; after the cycle ends the full retention
        window applies. Restoring an Issue restarts the window. Archived Issues
        are not deleted.
      </p>
      {error ? <p role="alert">{error}</p> : null}
      {notice ? <p role="status">{notice}</p> : null}
      {policy ? (
        <>
          <p className="text-small">
            {policy.days == null
              ? 'Automatic archiving is off.'
              : `Automatic archiving is on after ${policy.days} days.`}
          </p>
          <label className="text-small grid max-w-44 gap-1">
            Retention days
            <Input
              type="number"
              min={7}
              max={730}
              value={days}
              disabled={working}
              onChange={(event) => {
                setDays(event.target.value)
                setPreview(null)
              }}
            />
          </label>
          <div className="flex flex-wrap gap-2">
            <ActionButton
              type="button"
              variant="outline"
              busy={working}
              disabled={!result.success}
              onClick={review}
            >
              Preview eligible Issues
            </ActionButton>
            {preview && result.success && result.data === preview.days ? (
              <ActionButton
                type="button"
                busy={working}
                onClick={() => save(preview.days)}
              >
                {policy.days == null
                  ? 'Enable automatic archiving'
                  : 'Save retention policy'}
              </ActionButton>
            ) : null}
            {policy.days != null ? (
              <ActionButton
                type="button"
                variant="ghost"
                busy={working}
                onClick={() => save(null)}
              >
                Turn off
              </ActionButton>
            ) : null}
          </div>
          {preview ? (
            <p role="status">
              {preview.eligible}{' '}
              {preview.eligible === 1 ? 'Issue is' : 'Issues are'} eligible with
              a {preview.days}-day window. The next run checks eligibility again
              before archiving.
            </p>
          ) : null}
        </>
      ) : !error ? (
        <p>
          <Spinner aria-label="Loading retention policy" />
        </p>
      ) : null}
    </section>
  )
}
