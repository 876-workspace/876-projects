'use client'

import { recordDisplayName } from '@/lib/records/display-name'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { request } from '@/lib/client/request'
import { Card, CardContent } from '@/design-system/data/card'
import { Callout } from '@/design-system/data/callout'
import { ActionButton } from '@/design-system/primitives/action-button'
import { EntitySelect } from '@/design-system/adaptive/pickers/entity-select'
import { useUnsavedChanges } from '@/design-system/adaptive/form/use-unsaved-changes'

type Person = { id: string; name: string; email: string | null }
type ProjectPerson = {
  id: string
  membershipId: string
  role: 'lead' | 'editor' | 'viewer'
}

function roleLabel(role: ProjectPerson['role']): string {
  if (role === 'lead') return 'Lead'
  if (role === 'viewer') return 'Viewer'
  return 'Member'
}

export function ProjectCollaboratorsManager({
  projectId,
  collaborators,
  members,
  canEdit,
}: {
  projectId: string
  collaborators: ProjectPerson[]
  members: Person[]
  canEdit: boolean
}) {
  const unsaved = useUnsavedChanges()
  const router = useRouter()
  const [memberId, setMemberId] = useState('')
  const [role, setRole] = useState<'lead' | 'editor' | 'viewer'>('editor')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const root = `/api/projects/${encodeURIComponent(projectId)}/collaborators`

  async function mutate(path: string, method: string, body?: unknown) {
    if (pending) return false
    setPending(true)
    setError(null)
    try {
      const result = await request<unknown>(path, {
        method,
        headers: body ? { 'content-type': 'application/json' } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      })
      if (result.error) {
        setError(result.error.message)
        return false
      }
      unsaved.markClean()
      router.refresh()
      return true
    } catch {
      setError('Project people could not be updated.')
      return false
    } finally {
      setPending(false)
    }
  }

  const byId = new Map(members.map((member) => [member.id, member]))
  const available = members.filter(
    (member) => !collaborators.some((c) => c.membershipId === member.id)
  )
  const leadCount = collaborators.filter((c) => c.role === 'lead').length

  return (
    <Card>
      <CardContent>
        <div className="flex flex-col gap-3">
          <div>
            <h3 className="text-fg text-small font-semibold">People</h3>
            <p className="text-fg-muted text-caption mt-1">
              People listed here can access this project even when it is
              private. Leads and Members can edit; Viewers have read-only
              access.
            </p>
          </div>
          {error ? (
            <Callout tone="negative" role="alert" label="Person update failed">
              {error}
            </Callout>
          ) : null}
          {collaborators.length ? (
            <ul className="divide-line divide-y">
              {collaborators.map((c) => {
                const person = byId.get(c.membershipId)
                const name = recordDisplayName(
                  person?.name ?? person?.email,
                  'Former member',
                  c.membershipId
                )
                const email = recordDisplayName(
                  person?.email,
                  '',
                  c.membershipId
                )
                const onlyLead = c.role === 'lead' && leadCount <= 1
                return (
                  <li
                    key={c.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-2"
                  >
                    <div>
                      <p className="text-fg text-small">{name}</p>
                      {email && email !== name ? (
                        <p className="text-fg-muted text-caption">{email}</p>
                      ) : null}
                    </div>
                    {canEdit ? (
                      <div className="flex gap-2">
                        <select
                          aria-label={`Role for ${name}`}
                          className="rounded-control border-line bg-raised text-caption border px-2 py-1"
                          value={c.role}
                          disabled={pending}
                          onChange={(event) =>
                            void mutate(
                              `${root}/${encodeURIComponent(c.membershipId)}`,
                              'PATCH',
                              { role: event.target.value }
                            )
                          }
                        >
                          <option value="lead">Lead</option>
                          <option value="editor">Member</option>
                          <option value="viewer">Viewer</option>
                        </select>
                        <ActionButton
                          variant="secondary"
                          busy={pending}
                          disabled={onlyLead}
                          onClick={() =>
                            void mutate(
                              `${root}/${encodeURIComponent(c.membershipId)}`,
                              'DELETE'
                            )
                          }
                        >
                          Remove
                        </ActionButton>
                      </div>
                    ) : (
                      <span className="text-fg-muted text-caption">
                        {roleLabel(c.role)}
                      </span>
                    )}
                  </li>
                )
              })}
            </ul>
          ) : (
            <p className="text-fg-muted text-caption">
              No people are assigned to this project yet.
            </p>
          )}
          {canEdit ? (
            <form
              {...unsaved.formProps}
              className="flex flex-wrap items-end gap-3"
              onSubmit={async (event) => {
                event.preventDefault()
                if (!memberId) return
                if (
                  await mutate(root, 'POST', { membershipId: memberId, role })
                )
                  setMemberId('')
              }}
            >
              {unsaved.prompt}
              <label className="text-fg text-caption flex min-w-56 flex-col gap-1.5 font-medium">
                Add a person
                <EntitySelect
                  kind="person"
                  required
                  value={memberId}
                  onValueChange={(next) => setMemberId(next)}
                  options={available.map((item) => ({
                    value: item.id,
                    name: item.email
                      ? `${item.name} · ${item.email}`
                      : item.name,
                  }))}
                  placeholder="Choose a person"
                />
              </label>
              <label className="text-fg text-caption flex min-w-36 flex-col gap-1.5 font-medium">
                Role
                <select
                  className="rounded-control border-line bg-raised border px-3 py-2"
                  value={role}
                  onChange={(event) =>
                    setRole(event.target.value as 'lead' | 'editor' | 'viewer')
                  }
                >
                  <option value="lead">Lead</option>
                  <option value="editor">Member</option>
                  <option value="viewer">Viewer</option>
                </select>
              </label>
              <ActionButton type="submit" busy={pending} disabled={!memberId}>
                Add person
              </ActionButton>
            </form>
          ) : null}
        </div>
      </CardContent>
    </Card>
  )
}
