'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import type { OrgMember } from '@/types/users'

import {
  isSuperAdminRole,
  memberName,
  toAssignableOrgRole,
  type AssignableOrgRole,
} from '../_lib/member-utils.js'
import { ActionButton } from '@/design-system/primitives/action-button'
import { Button } from '@/design-system/primitives/button'

export function MemberRoleActions({
  member,
  isSelf,
  onRoleChanged,
  onRemoved,
}: {
  member: Pick<OrgMember, 'id' | 'role' | 'first_name' | 'last_name' | 'email'>
  isSelf: boolean
  onRoleChanged?: (nextRole: AssignableOrgRole) => void
  onRemoved?: () => void
}) {
  const router = useRouter()
  const [role, setRole] = useState<AssignableOrgRole>(
    toAssignableOrgRole(member.role)
  )
  const [busy, setBusy] = useState(false)
  const [confirmRemove, setConfirmRemove] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const locked = isSelf || isSuperAdminRole(member.role)
  const name = memberName(member)

  async function handleRoleChange(nextRole: AssignableOrgRole) {
    setBusy(true)
    setError(null)
    const response = await fetch(
      `/api/settings/users/${encodeURIComponent(member.id)}`,
      {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ role: nextRole }),
      }
    )
    const payload = (await response.json().catch(() => null)) as {
      error?: { message?: string } | null
    } | null
    setBusy(false)

    if (!response.ok) {
      setError(payload?.error?.message ?? 'Could not update role.')
      return
    }
    setRole(nextRole)
    onRoleChanged?.(nextRole)
    router.refresh()
  }

  async function handleRemove() {
    setBusy(true)
    setError(null)
    const response = await fetch(
      `/api/settings/users/${encodeURIComponent(member.id)}`,
      { method: 'DELETE' }
    )
    const payload = (await response.json().catch(() => null)) as {
      error?: { message?: string } | null
    } | null
    setBusy(false)

    if (!response.ok) {
      setError(payload?.error?.message ?? 'Could not remove member.')
      return
    }
    setConfirmRemove(false)
    onRemoved?.()
    router.refresh()
  }

  return (
    <div className="flex flex-col gap-1">
      <div className="flex flex-wrap items-center gap-2">
        <select
          aria-label={`Change role for ${name}`}
          value={role}
          disabled={busy || locked}
          onChange={(event) =>
            void handleRoleChange(event.target.value as AssignableOrgRole)
          }
          className="rounded-control border-line bg-raised text-fg text-caption border px-2 py-1"
        >
          <option value="admin">Admin</option>
          <option value="member">Member</option>
          <option value="guest">Guest</option>
        </select>
        {confirmRemove ? (
          <>
            <ActionButton
              type="button"
              size="sm"
              variant="outline"
              busy={busy}
              onClick={() => void handleRemove()}
              className="border-bad/40 text-bad-fg"
            >
              Confirm remove
            </ActionButton>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={busy}
              onClick={() => setConfirmRemove(false)}
            >
              Cancel
            </Button>
          </>
        ) : (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={busy || locked}
            onClick={() => setConfirmRemove(true)}
          >
            Remove
          </Button>
        )}
      </div>
      {error ? (
        <span role="alert" className="text-bad-fg text-caption">
          {error}
        </span>
      ) : null}
    </div>
  )
}
