'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import type { TeamHierarchyPreview } from '@876/projects/teams'
import { request } from '@/lib/client/request'
import { Card, CardContent } from '@/design-system/data/card'
import { Callout } from '@/design-system/data/callout'
import { ActionButton } from '@/design-system/primitives/action-button'
import { Button } from '@/design-system/primitives/button'
import { RecordSelect } from '@/features/pickers/record-select'

type TeamOption = { id: string; name: string; key: string }

export function TeamHierarchyManager({
  teamId,
  parentTeamId,
  teams,
  canManage,
}: {
  teamId: string
  parentTeamId: string | null
  teams: TeamOption[]
  canManage: boolean
}) {
  const router = useRouter()
  const [nextParent, setNextParent] = useState(parentTeamId ?? '')
  const [preview, setPreview] = useState<TeamHierarchyPreview | null>(null)
  const [previewParent, setPreviewParent] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function call<T>(
    path: string,
    method: string,
    body: unknown
  ): Promise<T | null> {
    setPending(true)
    setError(null)
    try {
      const result = await request<T>(path, {
        method,
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      })
      if (result.error) {
        setError(result.error.message)
        return null
      }
      return result.data
    } catch {
      setError('The hierarchy change could not be completed.')
      return null
    } finally {
      setPending(false)
    }
  }

  const base = `/api/teams/${encodeURIComponent(teamId)}`
  const parentLabel = teams.find((team) => team.id === parentTeamId)

  return (
    <Card>
      <CardContent>
        <h2 className="text-fg text-small font-semibold">Team hierarchy</h2>
        <p className="text-fg-muted text-caption mt-1">
          Parent Team:{' '}
          {parentLabel ? `${parentLabel.name} (${parentLabel.key})` : 'None'}
        </p>
        {error ? (
          <div className="mt-3">
            <Callout tone="negative" role="alert" label="Hierarchy not changed">
              {error}
            </Callout>
          </div>
        ) : null}
        {canManage ? (
          <>
            <form
              className="mt-3 flex flex-wrap items-end gap-3"
              onSubmit={async (event) => {
                event.preventDefault()
                const selected = nextParent || null
                const result = await call<TeamHierarchyPreview>(
                  `${base}/parent-preview`,
                  'POST',
                  { parentTeamId: selected }
                )
                if (result) {
                  setPreview(result)
                  setPreviewParent(selected)
                }
              }}
            >
              <label className="text-fg text-caption flex min-w-56 flex-col gap-1.5 font-medium">
                Parent Team
                <RecordSelect
                  kind="team"
                  value={nextParent}
                  onValueChange={(next) => {
                    setNextParent(next)
                    setPreview(null)
                  }}
                  options={teams
                    .filter((team) => team.id !== teamId)
                    .map((team) => ({
                      value: team.id,
                      name: `${team.name} (${team.key})`,
                    }))}
                  placeholder="Top level"
                  clearLabel="Top level"
                  offers={(id) => id !== teamId}
                />
              </label>
              <ActionButton
                type="submit"
                variant="secondary"
                busy={pending}
                disabled={nextParent === (parentTeamId ?? '')}
              >
                Preview change
              </ActionButton>
            </form>
            {preview ? (
              <div className="rounded-control border-line bg-filled mt-3 border p-3">
                <p className="text-fg text-caption font-medium">
                  {preview.change.affectedTeamIds.length} Team(s) will move.
                  Hierarchy depth changes from {preview.change.currentDepth} to{' '}
                  {preview.change.resultingDepth}.
                </p>
                <p className="text-fg-muted text-caption mt-1">
                  Add {preview.membershipEffects.parentMembershipSourcesAdded}{' '}
                  parent membership source(s); remove{' '}
                  {preview.membershipEffects.parentMembershipSourcesRemoved}.
                  Guest memberships exempt:{' '}
                  {preview.membershipEffects.guestMembershipsExempt};
                  inactive/ineligible memberships:{' '}
                  {preview.membershipEffects.ineligibleMemberships}.
                </p>
                <div className="mt-3 flex gap-2">
                  <ActionButton
                    type="button"
                    busy={pending}
                    onClick={async () => {
                      const result = await call(`${base}/parent`, 'PUT', {
                        parentTeamId: previewParent,
                        expectedUpdatedAt: preview.teamUpdatedAt,
                      })
                      if (result) {
                        setPreview(null)
                        router.refresh()
                      }
                    }}
                  >
                    Apply hierarchy change
                  </ActionButton>
                  <Button
                    type="button"
                    variant="ghost"
                    disabled={pending}
                    onClick={() => setPreview(null)}
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            ) : null}
          </>
        ) : null}
      </CardContent>
    </Card>
  )
}
