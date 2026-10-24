'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import type { TeamHierarchyPreview } from '@876/projects/teams'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsCard } from '@/design-system/primitives/projects-card'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { request } from '@/lib/client/request'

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

  async function call<T>(path: string, method: string, body: unknown): Promise<T | null> {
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
    <ProjectsCard>
      <h2 className="text-fg text-small font-semibold">Team hierarchy</h2>
      <p className="text-fg-muted text-caption mt-1">
        Parent Team: {parentLabel ? `${parentLabel.name} (${parentLabel.key})` : 'None'}
      </p>
      {error ? <div className="mt-3"><ProjectsNotice title="Hierarchy not changed" description={error} /></div> : null}
      {canManage ? (
        <>
          <form className="mt-3 flex flex-wrap items-end gap-3" onSubmit={async (event) => {
            event.preventDefault()
            const selected = nextParent || null
            const result = await call<TeamHierarchyPreview>(`${base}/parent-preview`, 'POST', { parentTeamId: selected })
            if (result) {
              setPreview(result)
              setPreviewParent(selected)
            }
          }}>
            <label className="text-fg text-caption flex min-w-56 flex-col gap-1.5 font-medium">
              Parent Team
              <select
                className="rounded-control border-line bg-surface text-fg border px-3 py-2"
                value={nextParent}
                onChange={(event) => { setNextParent(event.target.value); setPreview(null) }}
              >
                <option value="">Top level</option>
                {teams.filter((team) => team.id !== teamId).map((team) => (
                  <option key={team.id} value={team.id}>{team.name} ({team.key})</option>
                ))}
              </select>
            </label>
            <ProjectsButton type="submit" variant="secondary" disabled={pending || nextParent === (parentTeamId ?? '')}>
              Preview change
            </ProjectsButton>
          </form>
          {preview ? (
            <div className="rounded-control border-line bg-surface-2 mt-3 border p-3">
              <p className="text-fg text-caption font-medium">
                {preview.change.affectedTeamIds.length} Team(s) will move. Hierarchy depth changes from {preview.change.currentDepth} to {preview.change.resultingDepth}.
              </p>
              <p className="text-fg-muted text-caption mt-1">
                Add {preview.membershipEffects.parentMembershipSourcesAdded} parent membership source(s); remove {preview.membershipEffects.parentMembershipSourcesRemoved}. Guest memberships exempt: {preview.membershipEffects.guestMembershipsExempt}; inactive/ineligible memberships: {preview.membershipEffects.ineligibleMemberships}.
              </p>
              <div className="mt-3 flex gap-2">
                <ProjectsButton type="button" disabled={pending} onClick={async () => {
                  const result = await call(`${base}/parent`, 'PUT', {
                    parentTeamId: previewParent,
                    expectedUpdatedAt: preview.teamUpdatedAt,
                  })
                  if (result) { setPreview(null); router.refresh() }
                }}>Apply hierarchy change</ProjectsButton>
                <ProjectsButton type="button" variant="ghost" disabled={pending} onClick={() => setPreview(null)}>Cancel</ProjectsButton>
              </div>
            </div>
          ) : null}
        </>
      ) : null}
    </ProjectsCard>
  )
}
