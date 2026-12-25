'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { request } from '@/lib/client/request'
import { Card, CardContent } from '@/design-system/data/card'
import { Callout } from '@/design-system/data/callout'
import { ActionButton } from '@/design-system/primitives/action-button'
import { Button } from '@/design-system/primitives/button'

type ProjectVisibility = 'organization' | 'private'

export function ProjectVisibilityManager({
  projectId,
  visibility,
  peopleCount,
  teamsCount,
  canEdit,
}: {
  projectId: string
  visibility: ProjectVisibility
  peopleCount: number
  teamsCount: number
  canEdit: boolean
}) {
  const router = useRouter()
  const [savedVisibility, setSavedVisibility] =
    useState<ProjectVisibility>(visibility)
  const [draftVisibility, setDraftVisibility] =
    useState<ProjectVisibility>(visibility)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const hasPendingChange = draftVisibility !== savedVisibility
  const isPrivateDraft = draftVisibility === 'private'

  async function saveChange() {
    if (pending || !hasPendingChange) return
    setPending(true)
    setError(null)
    try {
      const result = await request<{ visibility?: ProjectVisibility }>(
        `/api/projects/${encodeURIComponent(projectId)}`,
        {
          method: 'PATCH',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ visibility: draftVisibility }),
        }
      )
      if (result.error) {
        setError(result.error.message)
        return
      }
      const next = result.data?.visibility ?? draftVisibility
      setSavedVisibility(next)
      setDraftVisibility(next)
      router.refresh()
    } catch {
      setError('Project visibility could not be updated.')
    } finally {
      setPending(false)
    }
  }

  return (
    <Card>
      <CardContent>
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0 flex-1">
              <h3 className="text-fg text-small font-semibold">
                Private project
              </h3>
              <p className="text-fg-muted text-caption mt-1">
                {savedVisibility === 'private'
                  ? 'This project is private. Only organization admins and the people and teams listed below can see or open it.'
                  : 'Visible to everyone in the organization except guests. Turn on Private project to restrict access to listed people, linked teams, and organization admins.'}
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-label="Private project"
              aria-checked={isPrivateDraft}
              disabled={!canEdit || pending}
              onClick={() => {
                setError(null)
                setDraftVisibility((current) =>
                  current === 'private' ? 'organization' : 'private'
                )
              }}
              className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 ${
                isPrivateDraft
                  ? 'border-accent bg-accent'
                  : 'border-line bg-filled'
              } ${!canEdit || pending ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'}`}
            >
              <span
                className={`bg-raised inline-block h-4 w-4 rounded-full transition-transform ${
                  isPrivateDraft ? 'translate-x-5' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          {error ? (
            <Callout
              tone="negative"
              role="alert"
              label="Visibility change failed"
            >
              {error}
            </Callout>
          ) : null}

          {hasPendingChange ? (
            <div
              role="region"
              aria-label="Visibility change effect"
              className="border-line bg-filled flex flex-col gap-3 rounded-lg border p-3"
            >
              <div className="flex flex-col gap-1">
                <p className="text-fg text-small font-medium">
                  {isPrivateDraft
                    ? 'Before you save: making this project private'
                    : 'Before you save: making this project visible to the organization'}
                </p>
                {isPrivateDraft ? (
                  <p className="text-fg-muted text-caption">
                    Only organization admins, the {peopleCount}{' '}
                    {peopleCount === 1 ? 'person' : 'people'} listed below, and
                    active members of the {teamsCount}{' '}
                    {teamsCount === 1 ? 'linked team' : 'linked teams'} will be
                    able to see or open this project. Everyone else in the
                    organization — and agents they launch — will not see it in
                    lists, search, docs, exports, notifications, reports, or
                    software graph edges.
                  </p>
                ) : (
                  <p className="text-fg-muted text-caption">
                    All active organization members (and agents they launch)
                    will be able to see and contribute to this project across
                    lists, search, docs, exports, and reports. Guests still only
                    see projects they are explicitly added to.
                  </p>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <ActionButton
                  type="button"
                  busy={pending}
                  onClick={() => void saveChange()}
                >
                  {isPrivateDraft
                    ? 'Save private setting'
                    : 'Save organization visibility'}
                </ActionButton>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={pending}
                  onClick={() => {
                    setError(null)
                    setDraftVisibility(savedVisibility)
                  }}
                >
                  Cancel
                </Button>
              </div>
            </div>
          ) : null}
        </div>
      </CardContent>
    </Card>
  )
}
