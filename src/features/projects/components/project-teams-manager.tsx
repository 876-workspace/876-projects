'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import type { SerializedTeam } from '@876/projects/teams'
import { request } from '@/lib/client/request'
import { Card, CardContent } from '@/design-system/data/card'
import { Callout } from '@/design-system/data/callout'
import { ActionButton } from '@/design-system/primitives/action-button'
import { RecordSelect } from '@/features/pickers/record-select'
import { useUnsavedChanges } from '@/design-system/adaptive/form/use-unsaved-changes'

type Association = {
  id: string
  teamId: string
  role: 'lead' | 'contributor'
  team: { name: string; key: string }
}

export function ProjectTeamsManager({
  projectId,
  teams,
  associations,
  canEdit,
}: {
  projectId: string
  teams: SerializedTeam[]
  associations: Association[]
  canEdit: boolean
}) {
  const unsaved = useUnsavedChanges()
  const router = useRouter()
  const [teamId, setTeamId] = useState('')
  const [role, setRole] = useState<'lead' | 'contributor'>(
    associations.some((association) => association.role === 'lead')
      ? 'contributor'
      : 'lead'
  )
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const path = `/api/projects/${encodeURIComponent(projectId)}/teams`

  async function mutate(url: string, method: string, body?: unknown) {
    if (pending) return false
    setPending(true)
    setError(null)
    try {
      const result = await request<unknown>(url, {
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
      setError('The Project Team association could not be changed.')
      return false
    } finally {
      setPending(false)
    }
  }

  const available = teams.filter(
    (team) =>
      !associations.some((association) => association.teamId === team.id)
  )

  return (
    <Card>
      <CardContent>
        <div className="flex flex-col gap-3">
          <div>
            <h2 className="text-fg text-small font-semibold">Teams</h2>
            <p className="text-fg-muted text-caption mt-1">
              The lead Team owns new work. Contributor Teams can share this
              Project while retaining their own Issue ownership.
            </p>
          </div>
          {error ? (
            <Callout
              tone="negative"
              role="alert"
              label="Project Teams not changed"
            >
              {error}
            </Callout>
          ) : null}
          {associations.length ? (
            <ul className="divide-line divide-y">
              {associations.map((association) => (
                <li
                  key={association.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-2.5"
                >
                  <div>
                    <p className="text-fg text-small">
                      {association.team.name}{' '}
                      <span className="text-fg-muted">
                        ({association.team.key})
                      </span>
                    </p>
                    <p className="text-fg-muted text-caption">
                      {association.role === 'lead'
                        ? 'Lead Team'
                        : 'Contributor'}
                    </p>
                  </div>
                  {canEdit ? (
                    <div className="flex items-center gap-2">
                      <select
                        aria-label={`Role for ${association.team.name}`}
                        className="rounded-control border-line bg-raised text-fg text-caption border px-2 py-1"
                        value={association.role}
                        disabled={pending}
                        onChange={(event) => {
                          const nextRole = event.target.value as
                            'lead' | 'contributor'
                          if (
                            nextRole === 'lead' &&
                            associations.some(
                              (item) =>
                                item.role === 'lead' &&
                                item.teamId !== association.teamId
                            ) &&
                            !window.confirm(
                              `Make ${association.team.name} the lead Team? The current lead will become a contributor.`
                            )
                          )
                            return
                          void mutate(
                            `${path}/${encodeURIComponent(association.teamId)}`,
                            'PATCH',
                            { role: nextRole }
                          )
                        }}
                      >
                        <option value="lead">Lead</option>
                        <option
                          value="contributor"
                          disabled={association.role === 'lead'}
                        >
                          Contributor
                        </option>
                      </select>
                      <ActionButton
                        type="button"
                        variant="secondary"
                        busy={pending}
                        disabled={association.role === 'lead'}
                        onClick={() =>
                          void mutate(
                            `${path}/${encodeURIComponent(association.teamId)}`,
                            'DELETE'
                          )
                        }
                      >
                        Remove
                      </ActionButton>
                    </div>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-fg-muted text-caption">
              No Team is associated with this Project yet.
            </p>
          )}
          {canEdit ? (
            <form
              {...unsaved.formProps}
              className="flex flex-wrap items-end gap-3"
              onSubmit={async (event) => {
                event.preventDefault()
                if (!teamId) return
                if (
                  role === 'lead' &&
                  associations.some(
                    (association) => association.role === 'lead'
                  ) &&
                  !window.confirm(
                    'Replace the current lead Team? It will become a contributor.'
                  )
                )
                  return
                if (await mutate(path, 'POST', { teamId, role })) setTeamId('')
              }}
            >
              {unsaved.prompt}
              <label className="text-fg text-caption flex min-w-56 flex-col gap-1.5 font-medium">
                Add a Team
                <RecordSelect
                  kind="team"
                  required
                  value={teamId}
                  onValueChange={(next) => setTeamId(next)}
                  options={available.map((item) => ({
                    value: item.id,
                    name: `${item.name} (${item.key})`,
                  }))}
                  placeholder="Choose a Team"
                  offers={(id) =>
                    !associations.some((entry) => entry.teamId === id)
                  }
                />
              </label>
              <label className="text-fg text-caption flex min-w-40 flex-col gap-1.5 font-medium">
                Role
                <select
                  className="rounded-control border-line bg-raised text-fg border px-3 py-2"
                  value={role}
                  onChange={(event) =>
                    setRole(event.target.value as 'lead' | 'contributor')
                  }
                >
                  <option value="lead">Lead Team</option>
                  <option
                    value="contributor"
                    disabled={
                      !associations.some(
                        (association) => association.role === 'lead'
                      )
                    }
                  >
                    Contributor
                  </option>
                </select>
              </label>
              <ActionButton type="submit" busy={pending} disabled={!teamId}>
                Add Team
              </ActionButton>
            </form>
          ) : null}
        </div>
      </CardContent>
    </Card>
  )
}
