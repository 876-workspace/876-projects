'use client'

import { useRouter } from 'next/navigation'
import { useState, type FormEvent } from 'react'

import type { InviteToken } from '@/types/users'

import type { InvitableProject } from '../_data.js'
import type { AssignableOrgRole } from '../_lib/member-utils.js'
import { Card, CardContent } from '@/design-system/data/card'
import { Callout } from '@/design-system/data/callout'
import { Button } from '@/design-system/primitives/button'
import { useUnsavedChanges } from '@/design-system/adaptive/form/use-unsaved-changes'

const ROLE_HINTS: Record<AssignableOrgRole, string> = {
  admin: 'Can see and manage all organization and private projects.',
  member:
    'Sees organization projects by default, plus any private projects granted.',
  guest: 'Sees only the specific projects granted to them.',
}

type InviteResponse = {
  data:
    | (InviteToken & {
        assignedProjectIds?: string[]
        pendingProjectIds?: string[]
      })
    | null
  error: { code: string; message: string } | null
}

async function copyText(text: string): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.clipboard?.writeText)
    return false
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    return false
  }
}

/** The form that invites a person; the invitations show in the list below. */
export function UsersInvitationsSection({
  projects,
}: {
  projects: InvitableProject[]
}) {
  const unsaved = useUnsavedChanges()
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<AssignableOrgRole>('member')
  const [selectedProjectIds, setSelectedProjectIds] = useState<string[]>([])
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [statusMessage, setStatusMessage] = useState<string | null>(null)
  const [latestLink, setLatestLink] = useState<{
    email: string
    url: string
  } | null>(null)

  function toggleProject(projectId: string) {
    setSelectedProjectIds((current) =>
      current.includes(projectId)
        ? current.filter((id) => id !== projectId)
        : [...current, projectId]
    )
  }

  async function handleInviteSubmit(event: FormEvent) {
    event.preventDefault()
    const trimmedEmail = email.trim()
    if (!trimmedEmail) {
      setError('Enter an email address.')
      return
    }
    setSubmitting(true)
    setError(null)
    setStatusMessage(null)

    const response = await fetch('/api/settings/users/invites', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: trimmedEmail,
        role,
        projectIds: selectedProjectIds,
      }),
    })
    const payload = (await response
      .json()
      .catch(() => null)) as InviteResponse | null
    setSubmitting(false)

    if (!response.ok || !payload?.data) {
      setError(payload?.error?.message ?? 'Could not create the invitation.')
      return
    }

    const created = payload.data
    setEmail('')
    setSelectedProjectIds([])

    if (created.url) setLatestLink({ email: created.email, url: created.url })
    const pendingNote =
      created.pendingProjectIds && created.pendingProjectIds.length > 0
        ? ` Add them to the ${created.pendingProjectIds.length} selected project${created.pendingProjectIds.length === 1 ? '' : 's'} once they accept.`
        : ''
    setStatusMessage(`Invitation created for ${created.email}.${pendingNote}`)
    unsaved.markClean()
    router.refresh()
  }

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardContent>
          <div className="flex flex-col gap-3">
            <div>
              <h2 className="text-fg text-small font-semibold">
                Invite people
              </h2>
              <p className="text-fg-muted text-caption mt-0.5">
                Send a seven-day organization invitation link and choose their
                role and projects.
              </p>
            </div>
            {error ? (
              <Callout
                tone="negative"
                role="alert"
                label="Invitation action failed"
              >
                {error}
              </Callout>
            ) : null}
            {statusMessage ? (
              <Callout tone="info" role="status">
                {statusMessage}
              </Callout>
            ) : null}
            {latestLink ? (
              <div className="border-line bg-filled flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2">
                <div className="min-w-0 flex-1">
                  <p className="text-fg text-caption font-medium">
                    Invitation link for {latestLink.email}
                  </p>
                  <p className="text-fg-muted text-caption truncate font-mono">
                    {latestLink.url}
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  type="button"
                  onClick={() => void copyText(latestLink.url)}
                >
                  Copy link
                </Button>
              </div>
            ) : null}
            <form
              {...unsaved.formProps}
              onSubmit={handleInviteSubmit}
              className="flex flex-col gap-3"
            >
              {unsaved.prompt}
              <div className="grid gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto] sm:items-end">
                <label className="text-fg-muted text-caption flex flex-col gap-1">
                  <span>Email</span>
                  <input
                    type="email"
                    name="email"
                    required
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    placeholder="name@company.com"
                    className="rounded-control border-line bg-raised text-fg text-small border px-2.5 py-1.5"
                  />
                </label>
                <label className="text-fg-muted text-caption flex flex-col gap-1">
                  <span>Role</span>
                  <select
                    name="role"
                    aria-label="Invite role"
                    value={role}
                    onChange={(event) =>
                      setRole(event.target.value as AssignableOrgRole)
                    }
                    className="rounded-control border-line bg-raised text-fg text-small border px-2.5 py-1.5"
                  >
                    <option value="admin">Admin</option>
                    <option value="member">Member</option>
                    <option value="guest">Guest</option>
                  </select>
                </label>
                <Button type="submit" loading={submitting}>
                  Invite
                </Button>
              </div>
              <p className="text-fg-muted text-caption">{ROLE_HINTS[role]}</p>
              {projects.length > 0 ? (
                <fieldset className="border-line rounded-lg border p-3">
                  <legend className="text-fg-muted text-caption px-1 font-medium">
                    Projects ({selectedProjectIds.length} selected)
                  </legend>
                  <div className="mt-1 grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
                    {projects.map((project) => {
                      const checked = selectedProjectIds.includes(project.id)
                      return (
                        <label
                          key={project.id}
                          className="text-fg text-caption flex cursor-pointer items-center gap-2 rounded px-1.5 py-1"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleProject(project.id)}
                          />
                          <span className="truncate font-medium">
                            {project.name}
                          </span>
                          <span className="text-fg-muted font-mono">
                            {project.key}
                          </span>
                          {project.visibility === 'private' ? (
                            <span className="text-fg-muted">(Private)</span>
                          ) : null}
                        </label>
                      )
                    })}
                  </div>
                </fieldset>
              ) : null}
            </form>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
