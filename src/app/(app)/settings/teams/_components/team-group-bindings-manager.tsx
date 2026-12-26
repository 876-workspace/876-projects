'use client'

import { recordDisplayName } from '@/lib/records/display-name'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { request } from '@/lib/client/request'
import { Card, CardContent } from '@/design-system/data/card'
import { Callout } from '@/design-system/data/callout'
import { ActionButton } from '@/design-system/primitives/action-button'
import { Button } from '@/design-system/primitives/button'
import { useUnsavedChanges } from '@/design-system/adaptive/form/use-unsaved-changes'

type Binding = {
  id: string
  groupId: string
  onUnbind: 'remove_group_sourced' | 'convert_to_direct'
}
type Group = { id: string; name: string }
type Preview = {
  affectedMemberships: number
  retainedMemberships: number
  membershipLosses: number
  convertibleMemberships: number
}

export function TeamGroupBindingsManager({
  teamId,
  groups,
  bindings,
}: {
  teamId: string
  groups: Group[]
  bindings: Binding[]
}) {
  const unsaved = useUnsavedChanges()
  const router = useRouter()
  const [groupId, setGroupId] = useState('')
  const [onUnbind, setOnUnbind] = useState<Binding['onUnbind']>(
    'remove_group_sourced'
  )
  const [preview, setPreview] = useState<{
    binding: Binding
    data: Preview
  } | null>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function call<T>(
    path: string,
    method: string,
    body?: unknown
  ): Promise<T | null> {
    setPending(true)
    setError(null)
    try {
      const result = await request<T>(path, {
        method,
        headers: body ? { 'content-type': 'application/json' } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      })
      if (result.error) {
        setError(result.error.message)
        return null
      }
      return result.data
    } catch {
      setError('The Group binding could not be changed.')
      return null
    } finally {
      setPending(false)
    }
  }

  const bindingPath = (id: string) =>
    `/api/teams/${encodeURIComponent(teamId)}/group-bindings/${encodeURIComponent(id)}`

  return (
    <Card>
      <CardContent>
        <h2 className="text-fg text-small font-semibold">876 Groups</h2>
        <p className="text-fg-muted text-caption mt-1">
          Group membership contributes Team membership while each person still
          needs Projects access in Core.
        </p>
        {error ? (
          <div className="mt-3">
            <Callout
              tone="negative"
              role="alert"
              label="Group binding not changed"
            >
              {error}
            </Callout>
          </div>
        ) : null}
        {bindings.length ? (
          <ul className="divide-line mt-3 divide-y">
            {bindings.map((binding) => (
              <li
                key={binding.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3"
              >
                <div>
                  <p className="text-fg text-small">
                    {recordDisplayName(
                      groups.find((group) => group.id === binding.groupId)
                        ?.name,
                      'Group unavailable',
                      binding.groupId
                    )}
                  </p>
                  <p className="text-fg-muted text-caption">
                    On unbind:{' '}
                    {binding.onUnbind === 'convert_to_direct'
                      ? 'keep current members directly'
                      : 'remove Group sourced membership'}
                  </p>
                </div>
                <div className="flex gap-2">
                  <ActionButton
                    type="button"
                    variant="secondary"
                    busy={pending}
                    onClick={async () => {
                      const result = await call(
                        `${bindingPath(binding.id)}/sync`,
                        'POST'
                      )
                      if (result) router.refresh()
                    }}
                  >
                    Sync now
                  </ActionButton>
                  <ActionButton
                    type="button"
                    variant="secondary"
                    busy={pending}
                    onClick={async () => {
                      const result = await call<Preview>(
                        `${bindingPath(binding.id)}/unbind-preview`,
                        'GET'
                      )
                      if (result) setPreview({ binding, data: result })
                    }}
                  >
                    Review unbind
                  </ActionButton>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-fg-muted text-caption mt-3">
            No Groups are connected to this Team.
          </p>
        )}
        {preview ? (
          <div className="rounded-control border-line bg-filled mt-3 border p-3">
            <p className="text-fg text-caption font-medium">
              Unbind affects {preview.data.affectedMemberships} memberships.{' '}
              {preview.data.membershipLosses} would lose Team access;{' '}
              {preview.data.retainedMemberships} have another source.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <ActionButton
                type="button"
                busy={pending}
                onClick={async () => {
                  const result = await call(
                    bindingPath(preview.binding.id),
                    'DELETE',
                    { choice: 'remove_group_sourced' }
                  )
                  if (result) {
                    setPreview(null)
                    router.refresh()
                  }
                }}
              >
                Remove Group source
              </ActionButton>
              <ActionButton
                type="button"
                variant="secondary"
                busy={pending}
                onClick={async () => {
                  const result = await call(
                    bindingPath(preview.binding.id),
                    'DELETE',
                    { choice: 'convert_to_direct' }
                  )
                  if (result) {
                    setPreview(null)
                    router.refresh()
                  }
                }}
              >
                Keep members directly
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
        <form
          {...unsaved.formProps}
          className="mt-4 flex flex-wrap items-end gap-3"
          onSubmit={async (event) => {
            event.preventDefault()
            const result = await call(
              `/api/teams/${encodeURIComponent(teamId)}/group-bindings`,
              'POST',
              { groupId, onUnbind }
            )
            if (result) {
              setGroupId('')
              unsaved.markClean()
              router.refresh()
            }
          }}
        >
          {unsaved.prompt}
          <label className="text-fg text-caption flex min-w-56 flex-col gap-1.5 font-medium">
            Core Group
            <select
              className="rounded-control border-line bg-raised text-fg border px-3 py-2"
              value={groupId}
              onChange={(event) => setGroupId(event.target.value)}
              required
            >
              <option value="">Choose a Group</option>
              {groups
                .filter(
                  (group) =>
                    !bindings.some((binding) => binding.groupId === group.id)
                )
                .map((group) => (
                  <option key={group.id} value={group.id}>
                    {group.name}
                  </option>
                ))}
            </select>
          </label>
          <label className="text-fg text-caption flex min-w-56 flex-col gap-1.5 font-medium">
            When unbinding
            <select
              className="rounded-control border-line bg-raised text-fg border px-3 py-2"
              value={onUnbind}
              onChange={(event) =>
                setOnUnbind(event.target.value as Binding['onUnbind'])
              }
            >
              <option value="remove_group_sourced">
                Remove Group sourced membership
              </option>
              <option value="convert_to_direct">
                Keep current members directly
              </option>
            </select>
          </label>
          <ActionButton type="submit" busy={pending} disabled={!groupId}>
            Connect Group
          </ActionButton>
        </form>
      </CardContent>
    </Card>
  )
}
