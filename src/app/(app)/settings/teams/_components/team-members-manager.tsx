'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { request } from '@/lib/client/request'
import { Users } from '@/components/ui/icons'
import { useActionCommands } from '@/design-system/adaptive/actions/action-commands'
import type { PageAction } from '@/design-system/adaptive/actions/types'
import { CollectionEditor } from '@/design-system/adaptive/collection-section/collection-editor'
import {
  CollectionRow,
  CollectionSection,
} from '@/design-system/adaptive/collection-section/collection-section'
import { EntitySelect } from '@/design-system/adaptive/pickers/entity-select'
import { Callout } from '@/design-system/data/callout'

type TeamMember = {
  membershipId: string
  role: 'owner' | 'member'
  status: 'active' | 'inactive'
  sourceTypes: string[]
  label: string
}
type Candidate = { id: string; label: string }

export function TeamMembersManager({
  teamId,
  members,
  candidates,
  canManage,
  actorMembershipId,
}: {
  teamId: string
  members: TeamMember[]
  candidates: Candidate[]
  canManage: boolean
  actorMembershipId: string
}) {
  const router = useRouter()
  const [target, setTarget] = useState('')
  const [adding, setAdding] = useState(false)
  const [pending, setPending] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const membersPath = `/api/teams/${encodeURIComponent(teamId)}/members`
  const memberPath = (id: string) => `${membersPath}/${encodeURIComponent(id)}`

  /** Saves one membership change, and answers why it failed. */
  async function send(
    path: string,
    method: 'POST' | 'PATCH' | 'DELETE',
    body?: unknown
  ): Promise<string | null> {
    try {
      const result = await request<unknown>(path, {
        method,
        headers: body ? { 'content-type': 'application/json' } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      })
      if (result.error) return result.error.message
      router.refresh()
      return null
    } catch {
      return 'The Team membership change could not be completed.'
    }
  }

  async function mutate(
    path: string,
    method: 'PATCH' | 'DELETE',
    body?: unknown
  ) {
    if (pending) return
    setPending(path)
    setError(null)
    setError(await send(path, method, body))
    setPending(null)
  }

  async function add() {
    // The editor keeps what was chosen and shows why it was not added.
    if (!target) throw new Error('Choose a person.')
    const failure = await send(membersPath, 'POST', {
      membershipId: target,
      role: 'member',
    })
    if (failure) throw new Error(failure)
    setTarget('')
  }

  useActionCommands({
    'team-members.role': (args) => {
      const member = members.find((entry) => entry.membershipId === args)
      if (member)
        void mutate(memberPath(member.membershipId), 'PATCH', {
          role: member.role === 'owner' ? 'member' : 'owner',
        })
    },
    'team-members.remove': (args) =>
      void mutate(memberPath(String(args)), 'DELETE'),
  })

  function rowActions(member: TeamMember): PageAction[] {
    if (!canManage) return []
    const row = {
      kind: 'command',
      placement: 'overflow',
      args: member.membershipId,
    } as const
    return [
      {
        ...row,
        id: 'role',
        label: member.role === 'owner' ? 'Make member' : 'Make owner',
        command: 'team-members.role',
        disabled: Boolean(pending),
      },
      {
        ...row,
        id: 'remove',
        label: 'Remove',
        tone: 'destructive',
        command: 'team-members.remove',
        disabled: Boolean(pending) || member.membershipId === actorMembershipId,
      },
    ]
  }

  return (
    <div className="flex flex-col gap-4">
      {error ? (
        <Callout tone="negative" role="alert" label="Membership not changed">
          {error}
        </Callout>
      ) : null}
      <CollectionSection
        title="People"
        items={members}
        emptyTitle="No members are listed."
        emptyIcon={<Users aria-hidden="true" />}
        addLabel="Add member"
        readOnly={!canManage}
        onAdd={() => setAdding(true)}
        renderRow={(member) => (
          <CollectionRow
            key={member.membershipId}
            title={member.label}
            subtitle={`${member.role} · ${member.sourceTypes.join(', ') || 'no source'} · ${member.status}`}
            actions={rowActions(member)}
          />
        )}
      />
      {canManage ? (
        <CollectionEditor
          id={`team-members.add.${teamId}`}
          open={adding}
          onOpenChange={setAdding}
          title="Add an organization member"
          onSave={add}
        >
          <EntitySelect
            kind="person"
            aria-label="Add an organization member"
            value={target}
            onValueChange={(next) => setTarget(next)}
            options={candidates.map((item) => ({
              value: item.id,
              name: item.label,
            }))}
            placeholder="Choose a person"
          />
          {candidates.length === 0 ? (
            <p className="text-fg-muted text-caption mt-3">
              Everyone in the organization is already on this Team.
            </p>
          ) : null}
        </CollectionEditor>
      ) : null}
    </div>
  )
}
