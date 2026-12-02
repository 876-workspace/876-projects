'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { request } from '@/lib/client/request'
import { Callout } from '@/design-system/data/callout'
import { Card, CardContent } from '@/design-system/data/card'
import { Button } from '@/design-system/primitives/button'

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
  const [pending, setPending] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function mutate(
    path: string,
    method: 'POST' | 'PATCH' | 'DELETE',
    body?: unknown
  ) {
    if (pending) return
    setPending(path)
    setError(null)
    try {
      const result = await request<unknown>(path, {
        method,
        headers: body ? { 'content-type': 'application/json' } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      })
      if (result.error) setError(result.error.message)
      else router.refresh()
    } catch {
      setError('The Team membership change could not be completed.')
    } finally {
      setPending(null)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {error ? (
        <Callout tone="negative" role="alert" label="Membership not changed">
          {error}
        </Callout>
      ) : null}
      <Card>
        <CardContent>
          <div>
            <h2 className="text-fg text-small font-semibold">People</h2>
            <ul className="divide-line mt-3 divide-y">
              {members.map((member) => (
                <li
                  key={member.membershipId}
                  className="flex flex-wrap items-center justify-between gap-3 py-3"
                >
                  <div className="min-w-0">
                    <p className="text-fg text-small">{member.label}</p>
                    <p className="text-fg-muted text-caption mt-0.5">
                      {member.role} ·{' '}
                      {member.sourceTypes.join(', ') || 'no source'} ·{' '}
                      {member.status}
                    </p>
                  </div>
                  {canManage ? (
                    <div className="flex items-center gap-2">
                      <select
                        aria-label={`Role for ${member.label}`}
                        className="rounded-control border-line bg-raised text-fg text-caption border px-2 py-1"
                        value={member.role}
                        disabled={Boolean(pending)}
                        onChange={(event) =>
                          void mutate(
                            `/api/teams/${encodeURIComponent(teamId)}/members/${encodeURIComponent(member.membershipId)}`,
                            'PATCH',
                            { role: event.target.value }
                          )
                        }
                      >
                        <option value="member">Member</option>
                        <option value="owner">Owner</option>
                      </select>
                      <Button
                        type="button"
                        variant="secondary"
                        disabled={
                          Boolean(pending) ||
                          member.membershipId === actorMembershipId
                        }
                        onClick={() =>
                          void mutate(
                            `/api/teams/${encodeURIComponent(teamId)}/members/${encodeURIComponent(member.membershipId)}`,
                            'DELETE'
                          )
                        }
                      >
                        Remove
                      </Button>
                    </div>
                  ) : null}
                </li>
              ))}
            </ul>
            {members.length === 0 ? (
              <p className="text-fg-muted text-caption mt-3">
                No members are listed.
              </p>
            ) : null}
          </div>
        </CardContent>
      </Card>
      {canManage ? (
        <Card>
          <CardContent>
            <form
              className="flex flex-wrap items-end gap-3"
              onSubmit={(event) => {
                event.preventDefault()
                if (!target) return
                void mutate(
                  `/api/teams/${encodeURIComponent(teamId)}/members`,
                  'POST',
                  { membershipId: target, role: 'member' }
                ).then(() => setTarget(''))
              }}
            >
              <label className="text-fg text-caption flex min-w-64 flex-col gap-1.5 font-medium">
                Add an organization member
                <select
                  className="rounded-control border-line bg-raised text-fg border px-3 py-2"
                  value={target}
                  onChange={(event) => setTarget(event.target.value)}
                  required
                >
                  <option value="">Choose a person</option>
                  {candidates.map((candidate) => (
                    <option key={candidate.id} value={candidate.id}>
                      {candidate.label}
                    </option>
                  ))}
                </select>
              </label>
              <Button type="submit" disabled={!target || Boolean(pending)}>
                Add member
              </Button>
            </form>
            {candidates.length === 0 ? (
              <p className="text-fg-muted text-caption mt-3">
                Everyone in the organization is already on this Team.
              </p>
            ) : null}
          </CardContent>
        </Card>
      ) : null}
    </div>
  )
}
