'use client'

import Link from 'next/link'
import { useParams } from 'next/navigation'

import { Badge } from '@/design-system/primitives/badge'
import type { OrgMember } from '@/types/users'

import { memberName, memberRoleLabel } from '../_lib/member-utils.js'
import { MemberAvatar } from './member-avatar.js'

/** The people beside an open member: the active ones, and the one open. */
export function UsersRail({ members }: { members: OrgMember[] }) {
  const params = useParams()
  const selectedId =
    typeof params?.membershipId === 'string' ? params.membershipId : null
  const rows = members.filter(
    (member) => member.status === 'active' || member.id === selectedId
  )
  return (
    <nav aria-label="Users" className="flex min-w-0 flex-col gap-0.5">
      {rows.length === 0 ? (
        <p className="text-fg-muted text-small py-12 text-center">No users</p>
      ) : (
        rows.map((member) => {
          const selected = member.id === selectedId
          return (
            <Link
              key={member.id}
              href={`/settings/users/${encodeURIComponent(member.id)}`}
              aria-label={`View user ${memberName(member)}`}
              aria-current={selected ? 'true' : undefined}
              className={
                selected
                  ? 'bg-filled flex items-center gap-3 rounded-[9px] px-2 py-2'
                  : 'hover:bg-filled focus-visible:outline-info flex items-center gap-3 rounded-[9px] px-2 py-2 focus-visible:outline-2 focus-visible:outline-offset-2'
              }
            >
              <MemberAvatar member={member} size="sm" />
              <span className="min-w-0 flex-1">
                <span className="text-fg text-small block truncate font-medium">
                  {memberName(member)}
                </span>
                <span className="text-fg-muted text-caption block truncate">
                  {member.position ?? memberRoleLabel(member.role)}
                </span>
              </span>
              {member.status === 'active' ? null : (
                <Badge tone="warning">
                  <span className="capitalize">{member.status}</span>
                </Badge>
              )}
            </Link>
          )
        })
      )}
    </nav>
  )
}
