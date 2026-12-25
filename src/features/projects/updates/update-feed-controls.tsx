'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import type { StatusUpdateFeedChange } from '@876/projects/contracts'
import { ActionButton } from '@/design-system/primitives/action-button'
import { request } from '@/lib/client/request'

export function FollowUpdateSubject({
  subjectType,
  subjectId,
  followed,
  directlyFollowed,
}: Pick<StatusUpdateFeedChange, 'subjectType' | 'subjectId'> & {
  followed: boolean
  directlyFollowed: boolean
}) {
  const router = useRouter()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const inherited = followed && !directlyFollowed
  async function toggle() {
    if (saving) return
    setSaving(true)
    setError('')
    try {
      const result = await request<StatusUpdateFeedChange>(
        '/api/project-updates',
        {
          method: 'PUT',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            subjectType,
            subjectId,
            following: !followed,
          }),
        }
      )
      if (!result.data)
        setError(result.error?.message ?? 'Could not change following.')
      else router.refresh()
    } catch {
      setError('Could not change following.')
    } finally {
      setSaving(false)
    }
  }
  return (
    <div className="text-small">
      <ActionButton
        type="button"
        size="sm"
        variant="outline"
        busy={saving}
        onClick={toggle}
      >
        {inherited ? 'Hide from Following' : followed ? 'Unfollow' : 'Follow'}
      </ActionButton>
      {inherited ? (
        <p className="text-fg-muted text-caption">
          Included via a followed initiative.
        </p>
      ) : null}
      {error ? <p role="alert">{error}</p> : null}
    </div>
  )
}

type DigestPreference = { enabled: boolean; revision: number }

export function WeeklyUpdateDigest({
  initial,
  organizationId,
}: {
  initial: DigestPreference
  organizationId: string
}) {
  const router = useRouter()
  const [preference, setPreference] = useState(initial)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [announcement, setAnnouncement] = useState('')
  async function toggle() {
    if (saving) return
    setSaving(true)
    setError('')
    try {
      const result = await request<DigestPreference>('/api/project-updates', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          organizationId,
          revision: preference.revision,
          enabled: !preference.enabled,
        }),
      })
      if (!result.data) {
        setError(
          result.error?.message ?? 'Could not save the weekly digest setting.'
        )
        router.refresh()
      } else {
        setPreference(result.data)
        setAnnouncement(
          result.data.enabled ? 'Weekly digest is on.' : 'Weekly digest is off.'
        )
      }
    } catch {
      setError('Could not save the weekly digest setting.')
    } finally {
      setSaving(false)
    }
  }
  return (
    <div className="text-small grid gap-1">
      <ActionButton
        type="button"
        variant="outline"
        size="sm"
        busy={saving}
        onClick={toggle}
      >
        {preference.enabled
          ? 'Turn off weekly digest'
          : 'Turn on weekly digest'}
      </ActionButton>
      <p className="text-fg-muted text-caption">
        One in-app notice for a week with readable updates you follow. No email.
      </p>
      {announcement ? <p role="status">{announcement}</p> : null}
      {error ? <p role="alert">{error}</p> : null}
    </div>
  )
}
