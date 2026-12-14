'use client'

import { useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/design-system/primitives/button'
import { NativeSelect } from '@/design-system/forms/native-select'

const NONE = ''

type OwnerOption = { id: string; name: string }

export function GoalOwnershipForm({
  goalId, teamId, ownerId, teams, people,
}: {
  goalId: string
  teamId: string | null
  ownerId: string | null
  teams: readonly OwnerOption[]
  people: readonly OwnerOption[]
}) {
  const router = useRouter()
  const [team, setTeam] = useState(teamId ?? NONE)
  const [owner, setOwner] = useState(ownerId ?? NONE)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const changed = team !== (teamId ?? NONE) || owner !== (ownerId ?? NONE)

  async function save(event: FormEvent) {
    event.preventDefault()
    if (pending || !changed) return
    setPending(true)
    setError(null)
    try {
      const response = await fetch(`/api/goals/${encodeURIComponent(goalId)}`, {
        method: 'PATCH', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          ...(team !== (teamId ?? NONE) ? { teamId: team || null } : {}),
          ...(owner !== (ownerId ?? NONE) ? { ownerUserId: owner || null } : {}),
        }),
      })
      if (!response.ok) {
        const result = await response.json().catch(() => null)
        setError(typeof result?.error === 'string' ? result.error : 'Ownership changes could not be saved.')
        return
      }
      router.refresh()
    } catch {
      setError('Ownership changes could not be saved.')
    } finally {
      setPending(false)
    }
  }

  return (
    <form onSubmit={save} aria-label="Goal ownership" className="flex flex-col gap-2">
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1">Team owner
          <NativeSelect value={team} onChange={(event) => setTeam(event.target.value)}>
            <option value={NONE}>No team</option>
            {teamId && !teams.some(({ id }) => id === teamId) ? (
              <option value={teamId}>Current team unavailable</option>
            ) : null}
            {teams.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
          </NativeSelect>
        </label>
        <label className="flex flex-col gap-1">Individual owner
          <NativeSelect value={owner} onChange={(event) => setOwner(event.target.value)}>
            <option value={NONE}>No individual</option>
            {ownerId && !people.some(({ id }) => id === ownerId) ? (
              <option value={ownerId}>Current owner unavailable</option>
            ) : null}
            {people.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
          </NativeSelect>
        </label>
        <Button type="submit" variant="secondary" disabled={pending || !changed}>
          {pending ? 'Saving…' : 'Save ownership'}
        </Button>
      </div>
      {error ? <p role="alert" className="text-bad text-small">{error}</p> : null}
    </form>
  )
}
