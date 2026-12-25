'use client'

import { useState, type FormEvent } from 'react'
import {
  publicSharingPolicySchema,
  type PublicSharingPolicy,
} from '@876/projects/contracts'
import { Button } from '@/design-system/primitives/button'
import { FormRow } from '@/design-system/forms/form-row'
import { NativeSelect } from '@/design-system/forms/native-select'
import { request } from '@/lib/client/request'
import { useUnsavedChanges } from '@/design-system/adaptive/form/use-unsaved-changes'

export function PublicSharingForm({
  initial,
  teams,
}: {
  initial: PublicSharingPolicy
  teams: { id: string; name: string }[] | null
}) {
  const unsaved = useUnsavedChanges()
  const [mode, setMode] = useState<PublicSharingPolicy['mode']>(initial.mode)
  const [teamIds, setTeamIds] = useState<string[]>(initial.teamIds)
  const [saved, setSaved] = useState<{
    mode: PublicSharingPolicy['mode']
    teamIds: string[]
  }>(initial)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const selectedVisibleIds = teamIds.filter((id) =>
    teams?.some((team) => team.id === id)
  )
  const hiddenCount = teamIds.length - selectedVisibleIds.length
  const dirty =
    mode !== saved.mode ||
    (mode === 'approved-lead-teams' &&
      (teamIds.length !== saved.teamIds.length ||
        teamIds.some((id) => !saved.teamIds.includes(id))))
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || !dirty) return
    setError('')
    setNotice('')
    if (mode === 'approved-lead-teams' && !teams) {
      setError('Teams are unavailable. Try again before changing exceptions.')
      return
    }
    const parsed = publicSharingPolicySchema.safeParse({
      mode,
      teamIds: mode === 'approved-lead-teams' ? teamIds : [],
    })
    if (!parsed.success) {
      setError('Select between 1 and 50 Teams, or choose Don’t allow.')
      return
    }
    setBusy(true)
    try {
      const result = await request<PublicSharingPolicy>('/api/public-sharing', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(parsed.data),
      })
      if (result.error || !result.data) {
        setError(
          result.error?.message ?? 'Public sharing policy could not be saved.'
        )
        return
      }
      unsaved.markClean()
      setSaved(result.data)
      setNotice('Public sharing policy saved.')
    } catch {
      setError('Public sharing policy could not be saved.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <form
      {...unsaved.formProps}
      onSubmit={submit}
      aria-label="Public sharing policy"
      className="max-w-lg space-y-5"
    >
      {unsaved.prompt}
      <FormRow label="Public release changelogs" htmlFor="public-sharing-mode">
        <NativeSelect
          id="public-sharing-mode"
          value={mode}
          onChange={(e) =>
            setMode(e.target.value as PublicSharingPolicy['mode'])
          }
        >
          <option value="allow">Allow Projects to opt in</option>
          <option value="off">Don’t allow</option>
          <option value="approved-lead-teams">
            Allow only selected lead Teams
          </option>
        </NativeSelect>
      </FormRow>
      <p className="text-fg-muted text-caption">
        Blocking public sharing hides existing changelog links and feeds without
        deleting releases, notes or saved public flags. Allowing it again may
        restore those links.
      </p>
      {mode === 'approved-lead-teams' && (
        <fieldset className="space-y-2">
          <legend>Allowed lead Teams</legend>
          {teams === null ? (
            <p role="alert">Teams could not be loaded.</p>
          ) : (
            teams.map(({ id, name }) => (
              <label key={id} className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={teamIds.includes(id)}
                  onChange={(e) => {
                    const checked = e.target.checked
                    setTeamIds((current) =>
                      checked
                        ? [...current, id]
                        : current.filter((teamId) => teamId !== id)
                    )
                  }}
                />{' '}
                {name}
              </label>
            ))
          )}
          {teams !== null && hiddenCount > 0 && (
            <Button
              type="button"
              variant="outline"
              onClick={() => setTeamIds(selectedVisibleIds)}
            >
              Remove {hiddenCount} unavailable{' '}
              {hiddenCount === 1 ? 'Team' : 'Teams'}
            </Button>
          )}
          <p className="text-fg-muted text-caption">
            The Team must be active and lead the Project. Contributor Teams
            don’t grant an exception.
          </p>
        </fieldset>
      )}
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      <Button type="submit" loading={busy} disabled={!dirty}>
        Save public sharing policy
      </Button>
    </form>
  )
}
