'use client'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { ActionButton } from '@/design-system/primitives/action-button'

type Binding = {
  id: string
  teamId?: string
  groupId?: string
  status: string
  lastSyncedAt?: number | null
  lastSyncStatus?: string | null
  lastSyncError?: string | null
}
type Member = {
  membershipId: string
  status: 'active' | 'inactive'
  sources: { sourceType: string; sourceId: string }[]
}
export function TeamspaceBindingsManager({
  teamspaceId,
  teams,
  groups,
  members,
}: {
  teamspaceId: string
  teams: Binding[]
  groups: Binding[]
  members: Member[]
}) {
  const router = useRouter()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')
  async function mutate(
    kind: 'members' | 'team-bindings' | 'group-bindings',
    method: 'POST' | 'DELETE',
    id?: string,
    field?: 'teamId' | 'groupId' | 'membershipId',
    value?: string
  ) {
    setBusy(`${kind}:${id ?? 'new'}`)
    setError('')
    const url = `/api/docs-teamspaces/${encodeURIComponent(teamspaceId)}/${kind}${id ? `/${encodeURIComponent(id)}` : ''}`
    const response = await fetch(url, {
      method,
      headers: { 'content-type': 'application/json' },
      ...(field ? { body: JSON.stringify({ [field]: value }) } : {}),
    })
    const payload = await response.json().catch(() => null)
    setBusy('')
    if (!response.ok) {
      setError(payload?.error ?? 'The binding could not be updated.')
      return
    }
    router.refresh()
  }
  return (
    <div className="grid gap-4">
      <section className="rounded-control border-line bg-raised border p-4">
        <h2 className="text-fg text-small font-semibold">Direct members</h2>
        <form
          className="mt-3 flex gap-2"
          onSubmit={(event) => {
            event.preventDefault()
            const form = new FormData(event.currentTarget)
            void mutate(
              'members',
              'POST',
              undefined,
              'membershipId',
              String(form.get('membershipId') ?? '')
            )
            event.currentTarget.reset()
          }}
        >
          <input
            required
            name="membershipId"
            placeholder="Organization Membership ID"
            className="rounded-control border-line text-caption min-w-0 flex-1 border px-3 py-2"
          />
          <ActionButton
            variant={null}
            size={null}
            busy={busy !== ''}
            type="submit"

            className="rounded-control bg-accent text-on-accent text-caption px-3 py-2"
          >
            Add member
          </ActionButton>
        </form>
        <ul className="divide-line mt-3 divide-y">
          {members.map((member) => (
            <li
              key={member.membershipId}
              className="flex items-center justify-between gap-3 py-2"
            >
              <span>
                <code className="text-caption">{member.membershipId}</code>
                <span className="text-fg-muted text-caption ml-2">
                  {member.sources.map((source) => source.sourceType).join(', ')}
                </span>
              </span>
              {member.sources.some(
                (source) => source.sourceType === 'direct'
              ) ? (
                <ActionButton
                  variant={null}
                  size={null}
                  busy={busy !== ''}

                  onClick={() =>
                    void mutate('members', 'DELETE', member.membershipId)
                  }
                  className="text-danger text-caption underline"
                >
                  Remove direct access
                </ActionButton>
              ) : null}
            </li>
          ))}
        </ul>
        {members.length === 0 ? (
          <p className="text-fg-muted text-caption mt-2">
            No explicit members.
          </p>
        ) : null}
      </section>
      <section className="rounded-control border-line bg-raised border p-4">
        <h2 className="text-fg text-small font-semibold">
          Projects Team links
        </h2>
        <p className="text-fg-muted text-caption mt-1">
          Team membership adds navigation access to this Teamspace. It never
          grants Docs page access.
        </p>
        <form
          className="mt-3 flex gap-2"
          onSubmit={(event) => {
            event.preventDefault()
            const form = new FormData(event.currentTarget)
            void mutate(
              'team-bindings',
              'POST',
              undefined,
              'teamId',
              String(form.get('teamId') ?? '')
            )
            event.currentTarget.reset()
          }}
        >
          <input
            required
            name="teamId"
            placeholder="Team ID"
            className="rounded-control border-line text-caption min-w-0 flex-1 border px-3 py-2"
          />
          <ActionButton
            variant={null}
            size={null}
            busy={busy !== ''}
            type="submit"

            className="rounded-control bg-accent text-on-accent text-caption px-3 py-2"
          >
            Link Team
          </ActionButton>
        </form>
        <ul className="divide-line mt-3 divide-y">
          {teams.map((binding) => (
            <li
              key={binding.id}
              className="flex items-center justify-between gap-3 py-2"
            >
              <span>
                <code className="text-caption">{binding.teamId}</code>
                <span className="text-fg-muted text-caption ml-2">
                  {binding.lastSyncStatus ?? 'not synced'}
                </span>
                {binding.lastSyncError ? (
                  <span className="text-danger text-caption ml-2">
                    {binding.lastSyncError}
                  </span>
                ) : null}
              </span>
              <span className="flex gap-2">
                <ActionButton
                  variant={null}
                  size={null}
                  busy={busy !== ''}

                  onClick={() =>
                    void mutate('team-bindings', 'POST', binding.id)
                  }
                  className="text-caption underline"
                >
                  Sync
                </ActionButton>
                <ActionButton
                  variant={null}
                  size={null}
                  busy={busy !== ''}

                  onClick={() =>
                    void mutate('team-bindings', 'DELETE', binding.id)
                  }
                  className="text-danger text-caption underline"
                >
                  Unlink
                </ActionButton>
              </span>
            </li>
          ))}
        </ul>
        {teams.length === 0 ? (
          <p className="text-fg-muted text-caption mt-2">No Teams linked.</p>
        ) : null}
      </section>
      <section className="rounded-control border-line bg-raised border p-4">
        <h2 className="text-fg text-small font-semibold">Core Group links</h2>
        <p className="text-fg-muted text-caption mt-1">
          Group membership is synchronized as a separate navigation source. It
          does not grant Projects access.
        </p>
        <form
          className="mt-3 flex gap-2"
          onSubmit={(event) => {
            event.preventDefault()
            const form = new FormData(event.currentTarget)
            void mutate(
              'group-bindings',
              'POST',
              undefined,
              'groupId',
              String(form.get('groupId') ?? '')
            )
            event.currentTarget.reset()
          }}
        >
          <input
            required
            name="groupId"
            placeholder="Core Group ID"
            className="rounded-control border-line text-caption min-w-0 flex-1 border px-3 py-2"
          />
          <ActionButton
            variant={null}
            size={null}
            busy={busy !== ''}
            type="submit"

            className="rounded-control bg-accent text-on-accent text-caption px-3 py-2"
          >
            Link Group
          </ActionButton>
        </form>
        <ul className="divide-line mt-3 divide-y">
          {groups.map((binding) => (
            <li
              key={binding.id}
              className="flex items-center justify-between gap-3 py-2"
            >
              <span>
                <code className="text-caption">{binding.groupId}</code>
                <span className="text-fg-muted text-caption ml-2">
                  {binding.lastSyncStatus ?? 'not synced'}
                </span>
                {binding.lastSyncError ? (
                  <span className="text-danger text-caption ml-2">
                    {binding.lastSyncError}
                  </span>
                ) : null}
              </span>
              <span className="flex gap-2">
                <ActionButton
                  variant={null}
                  size={null}
                  busy={busy !== ''}

                  onClick={() =>
                    void mutate('group-bindings', 'POST', binding.id)
                  }
                  className="text-caption underline"
                >
                  Sync
                </ActionButton>
                <ActionButton
                  variant={null}
                  size={null}
                  busy={busy !== ''}

                  onClick={() =>
                    void mutate('group-bindings', 'DELETE', binding.id)
                  }
                  className="text-danger text-caption underline"
                >
                  Unlink
                </ActionButton>
              </span>
            </li>
          ))}
        </ul>
        {groups.length === 0 ? (
          <p className="text-fg-muted text-caption mt-2">No Groups linked.</p>
        ) : null}
      </section>
      {error ? (
        <p role="alert" className="text-danger text-caption">
          {error}
        </p>
      ) : null}
    </div>
  )
}
