'use client'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import type { SerializedTeam } from '@876/projects/teams'
import { request } from '@/lib/client/request'
import { Card, CardContent } from '@/design-system/data/card'
import { Callout } from '@/design-system/data/callout'
import { Button } from '@/design-system/primitives/button'

type PersonTeam = {
  id: string
  name: string
  key: string
  role: 'owner' | 'member'
  sources: { sourceType: string; sourceId: string }[]
}
export function PersonTeamMemberships({
  membershipId,
  teams,
  manageableTeams,
  canEdit,
}: {
  membershipId: string
  teams: PersonTeam[]
  manageableTeams: SerializedTeam[]
  canEdit: boolean
}) {
  const router = useRouter()
  const [teamId, setTeamId] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const current = new Set(teams.map((team) => team.id))
  const manageableIds = new Set(manageableTeams.map((team) => team.id))
  const available = manageableTeams.filter((team) => !current.has(team.id))
  async function mutate(path: string, method: string, body?: unknown) {
    if (busy) return false
    setBusy(true)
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
      router.refresh()
      return true
    } catch {
      setError('Team membership could not be changed.')
      return false
    } finally {
      setBusy(false)
    }
  }
  return (
    <Card>
      <CardContent>
        <div className="flex flex-col gap-3">
          <div>
            <h2 className="text-fg text-small font-semibold">
              Team membership
            </h2>
            <p className="text-fg-muted text-caption mt-1">
              Changes use the Team owner’s authority. Group and hierarchy
              membership sources are kept separate.
            </p>
          </div>
          {error ? (
            <Callout
              tone="negative"
              role="alert"
              label="Team membership unchanged"
            >
              {error}
            </Callout>
          ) : null}
          {teams.length ? (
            <ul className="divide-line divide-y">
              {teams.map((team) => (
                <li
                  key={team.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-2"
                >
                  <div>
                    <p className="text-fg text-small">
                      {team.name}{' '}
                      <span className="text-fg-muted">({team.key})</span>
                    </p>
                    <p className="text-fg-muted text-caption">
                      {team.role} ·{' '}
                      {team.sources
                        .map((source) => source.sourceType)
                        .join(', ')}
                    </p>
                  </div>
                  {canEdit &&
                  manageableIds.has(team.id) &&
                  team.sources.some(
                    (source) => source.sourceType === 'direct'
                  ) ? (
                    <Button
                      variant="secondary"
                      disabled={busy}
                      onClick={() =>
                        void mutate(
                          `/api/teams/${encodeURIComponent(team.id)}/members/${encodeURIComponent(membershipId)}`,
                          'DELETE'
                        )
                      }
                    >
                      Remove direct access
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-fg-muted text-caption">
              No visible Team memberships.
            </p>
          )}
          {canEdit && available.length ? (
            <form
              className="flex flex-wrap items-end gap-3"
              onSubmit={async (event) => {
                event.preventDefault()
                if (!teamId) return
                if (
                  await mutate(
                    `/api/teams/${encodeURIComponent(teamId)}/members`,
                    'POST',
                    { membershipId, role: 'member' }
                  )
                )
                  setTeamId('')
              }}
            >
              <label className="text-fg text-caption flex min-w-56 flex-col gap-1.5 font-medium">
                Add to a Team
                <select
                  required
                  className="rounded-control border-line bg-raised border px-3 py-2"
                  value={teamId}
                  onChange={(event) => setTeamId(event.target.value)}
                >
                  <option value="">Choose a Team</option>
                  {available.map((team) => (
                    <option key={team.id} value={team.id}>
                      {team.name} ({team.key})
                    </option>
                  ))}
                </select>
              </label>
              <Button type="submit" disabled={busy || !teamId}>
                Add to Team
              </Button>
            </form>
          ) : null}
        </div>
      </CardContent>
    </Card>
  )
}
