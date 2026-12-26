'use client'

import { recordDisplayName } from '@/lib/records/display-name'
import { useState } from 'react'
import { request } from '@/lib/client/request'
import { Card, CardContent } from '@/design-system/data/card'
import { Callout } from '@/design-system/data/callout'
import { Switch } from '@/design-system/forms/switch'
import { useDraftGuard } from '@/design-system/adaptive/form/use-draft-guard'
import { ActionButton } from '@/design-system/primitives/action-button'
import { RecordSelect } from '@/features/pickers/record-select'

type Person = { userId: string; label: string }

export function TeamTriageSettings({
  teamId,
  initial,
  people,
  canManage,
}: {
  teamId: string
  initial: {
    triageEnabled: boolean
    triageApiEnabled: boolean
    triageOwnerUserId: string | null
    triageRotationUserIds: string[]
  }
  people: Person[]
  canManage: boolean
}) {
  const [enabled, setEnabled] = useState(initial.triageEnabled)
  const [apiEnabled, setApiEnabled] = useState(initial.triageApiEnabled)
  const [owner, setOwner] = useState(initial.triageOwnerUserId ?? '')
  const [rotation, setRotation] = useState(initial.triageRotationUserIds)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const draft = JSON.stringify([enabled, apiEnabled, owner, rotation])
  const [baseline, setBaseline] = useState(draft)
  const unsaved = useDraftGuard(draft !== baseline)
  const label = (userId: string) =>
    recordDisplayName(
      people.find((person) => person.userId === userId)?.label,
      'Former member',
      userId
    )

  async function save() {
    setPending(true)
    setError(null)
    setSaved(false)
    const result = await request<unknown>(
      `/api/teams/${encodeURIComponent(teamId)}`,
      {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          triageEnabled: enabled,
          triageApiEnabled: apiEnabled,
          triageOwnerUserId: owner || null,
          triageRotationUserIds: rotation,
        }),
      }
    )
    setPending(false)
    if (result.error) setError(result.error.message)
    else {
      setBaseline(draft)
      setSaved(true)
    }
  }

  return (
    <Card>
      <CardContent>
        <section
          aria-labelledby="team-triage-heading"
          className="flex flex-col gap-4 p-4"
        >
          {unsaved.prompt}
          <div>
            <h2
              id="team-triage-heading"
              className="text-fg text-heading font-medium"
            >
              Triage
            </h2>
            <p className="text-fg-muted text-caption">
              Items from integrations, imports and non-members wait here for
              review before they enter the workflow.
            </p>
          </div>
          {error ? (
            <Callout
              tone="negative"
              role="alert"
              label="Triage settings were not saved"
            >
              {error}
            </Callout>
          ) : null}
          <div className="flex items-center gap-3">
            <Switch
              aria-label="Enable triage"
              checked={enabled}
              disabled={!canManage || pending}
              onCheckedChange={setEnabled}
            />
            <span className="text-small">Enable triage for this Team</span>
          </div>
          <div className="flex items-center gap-3">
            <Switch
              aria-label="Send API-created items to triage"
              checked={apiEnabled}
              disabled={!canManage || pending || !enabled}
              onCheckedChange={setApiEnabled}
            />
            <span className="text-small">
              Send items created through the API to triage
            </span>
          </div>
          <label className="text-caption flex flex-col gap-1">
            Triage owner (notified of each new item)
            <RecordSelect
              kind="person"
              disabled={!canManage || pending}
              value={owner}
              onValueChange={(next) => setOwner(next)}
              options={people.map((item) => ({
                value: item.userId,
                name: item.label,
              }))}
              placeholder="No owner"
              clearLabel="No owner"
            />
          </label>
          <fieldset
            className="flex flex-col gap-1"
            disabled={!canManage || pending}
          >
            <legend className="text-caption">
              Weekly rotation (overrides the owner when set)
            </legend>
            {people.map((person) => (
              <label
                key={person.userId}
                className="text-small flex items-center gap-2"
              >
                <input
                  type="checkbox"
                  checked={rotation.includes(person.userId)}
                  onChange={(event) =>
                    setRotation((previous) =>
                      event.target.checked
                        ? [...previous, person.userId]
                        : previous.filter((id) => id !== person.userId)
                    )
                  }
                />
                {person.label}
              </label>
            ))}
            {rotation.length > 0 ? (
              <p className="text-fg-muted text-caption">
                Order: {rotation.map(label).join(' then ')}
              </p>
            ) : null}
          </fieldset>
          {canManage ? (
            <div className="flex items-center gap-3">
              <ActionButton
                size="sm"
                busy={pending}
                onClick={() => void save()}
              >
                Save triage settings
              </ActionButton>
              {saved ? (
                <span role="status" className="text-fg-muted text-caption">
                  Saved
                </span>
              ) : null}
            </div>
          ) : (
            <p className="text-fg-muted text-caption">
              Only Team owners can change triage settings.
            </p>
          )}
        </section>
      </CardContent>
    </Card>
  )
}
