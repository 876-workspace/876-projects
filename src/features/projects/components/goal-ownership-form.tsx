'use client'

import { useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/design-system/primitives/button'
import { RecordSelect } from '@/features/pickers/record-select'
import { useUnsavedChanges } from '@/design-system/adaptive/form/use-unsaved-changes'

const NONE = ''

type OwnerOption = { id: string; name: string }

export function GoalOwnershipForm({
  goalId,
  teamId,
  ownerId,
  teams,
  people,
}: {
  goalId: string
  teamId: string | null
  ownerId: string | null
  teams: readonly OwnerOption[]
  people: readonly OwnerOption[]
}) {
  const unsaved = useUnsavedChanges()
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
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          ...(team !== (teamId ?? NONE) ? { teamId: team || null } : {}),
          ...(owner !== (ownerId ?? NONE)
            ? { ownerUserId: owner || null }
            : {}),
        }),
      })
      if (!response.ok) {
        const result = await response.json().catch(() => null)
        setError(
          typeof result?.error === 'string'
            ? result.error
            : 'Ownership changes could not be saved.'
        )
        return
      }
      unsaved.markClean()
      router.refresh()
    } catch {
      setError('Ownership changes could not be saved.')
    } finally {
      setPending(false)
    }
  }

  return (
    <form
      {...unsaved.formProps}
      onSubmit={save}
      aria-label="Goal ownership"
      className="flex flex-col gap-2"
    >
      {unsaved.prompt}
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1">
          Team owner
          <RecordSelect
            kind="team"
            value={team === NONE ? '' : team}
            onValueChange={(next) => setTeam(next || NONE)}
            options={[
              ...(teamId && !teams.some(({ id }) => id === teamId)
                ? [{ value: teamId, name: 'Current team unavailable' }]
                : []),
              ...teams.map(({ id, name }) => ({ value: id, name })),
            ]}
            placeholder="No team"
            clearLabel="No team"
          />
        </label>
        <label className="flex flex-col gap-1">
          Individual owner
          <RecordSelect
            kind="person"
            value={owner === NONE ? '' : owner}
            onValueChange={(next) => setOwner(next || NONE)}
            options={[
              ...(ownerId && !people.some(({ id }) => id === ownerId)
                ? [{ value: ownerId, name: 'Current owner unavailable' }]
                : []),
              ...people.map(({ id, name }) => ({ value: id, name })),
            ]}
            placeholder="No individual"
            clearLabel="No individual"
          />
        </label>
        <Button
          type="submit"
          variant="secondary"
          loading={pending}
          disabled={!changed}
        >
          Save ownership
        </Button>
      </div>
      {error ? (
        <p role="alert" className="text-bad text-small">
          {error}
        </p>
      ) : null}
    </form>
  )
}
