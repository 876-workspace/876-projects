'use client'

import { useMemo } from 'react'
import Link from 'next/link'
import { useParams, useSearchParams } from 'next/navigation'

import {
  ProjectsTable,
  ProjectsTableEmpty,
} from '@/design-system/data/projects-table'
import { ProjectsTableCard } from '@/design-system/data/projects-table-card'
import { StatusDot } from '@/design-system/data/status-dot'
import { memberName, memberRoleLabel } from '../_lib/member-utils'
import { resolveUserStatus } from '../_lib/user-status'
import type { OrgMember } from '@/types/users'

import { MemberAvatar } from './member-avatar'

function memberHref(id: string): string {
  return `/settings/users/${encodeURIComponent(id)}`
}

export function UsersList({ members }: { members: OrgMember[] }) {
  const params = useParams()
  const searchParams = useSearchParams()
  const selectedId =
    typeof params?.membershipId === 'string' ? params.membershipId : null
  const status = resolveUserStatus(searchParams.get('status'))
  // A layout receives no `searchParams`, so the filter is read here on the
  // client, where it stays current across navigations. Active is the default;
  // `all` is the explicit opt-out that keeps every row.
  const rows = useMemo(
    () =>
      status === 'all'
        ? members
        : members.filter((member) => member.status === status),
    [members, status]
  )

  if (!selectedId) {
    return (
      <ProjectsTableCard
        title="Users"
        footer={`${rows.length} users in this view`}
      >
        <ProjectsTable
          caption="Users"
          columns={[
            { key: 'member', header: 'Member' },
            { key: 'email', header: 'Email' },
            { key: 'position', header: 'Position' },
            { key: 'role', header: 'Organization role' },
            { key: 'status', header: 'Status' },
          ]}
        >
          {rows.length === 0 ? (
            <ProjectsTableEmpty colSpan={5} title="No users" />
          ) : (
            rows.map((member) => {
              const name = memberName(member)
              return (
                <tr key={member.id}>
                  <td>
                    <div className="flex items-center gap-3">
                      <MemberAvatar member={member} />
                      <div className="min-w-0">
                        <Link
                          href={memberHref(member.id)}
                          aria-label={`View user ${name}`}
                          className="text-fg focus-visible:outline-info rounded-sm text-[12.5px] font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
                        >
                          {name}
                        </Link>
                        <p className="text-fg-muted text-[11.5px]">
                          {member.email ?? `@${member.user_id}`}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className="text-fg-muted text-[12.5px]">
                    {member.email ?? '—'}
                  </td>
                  <td className="text-fg-muted text-[12.5px]">
                    {member.position ?? '—'}
                  </td>
                  <td>
                    <StatusDot tone="neutral">
                      {memberRoleLabel(member.role)}
                    </StatusDot>
                  </td>
                  <td>
                    <StatusDot
                      tone={member.status === 'active' ? 'positive' : 'warning'}
                    >
                      <span className="capitalize">{member.status}</span>
                    </StatusDot>
                  </td>
                </tr>
              )
            })
          )}
        </ProjectsTable>
      </ProjectsTableCard>
    )
  }

  return (
    <nav aria-label="Users" className="flex min-w-0 flex-col gap-0.5">
      {rows.length === 0 ? (
        <p className="text-fg-muted py-12 text-center text-[12.5px]">
          No users match this view
        </p>
      ) : (
        rows.map((member) => {
          const selected = member.id === selectedId
          return (
            <Link
              key={member.id}
              href={memberHref(member.id)}
              aria-label={`View user ${memberName(member)}`}
              aria-current={selected ? 'true' : undefined}
              className={
                selected
                  ? 'bg-surface-2 flex items-center gap-3 rounded-[9px] px-2 py-2'
                  : 'hover:bg-surface-2 focus-visible:outline-info flex items-center gap-3 rounded-[9px] px-2 py-2 focus-visible:outline-2 focus-visible:outline-offset-2'
              }
            >
              <MemberAvatar member={member} size="sm" />
              <span className="min-w-0 flex-1">
                <span className="text-fg block truncate text-[12.5px] font-medium">
                  {memberName(member)}
                </span>
                <span className="text-fg-muted block truncate text-[11.5px]">
                  {member.position ?? memberRoleLabel(member.role)}
                </span>
              </span>
              {member.status === 'active' ? null : (
                <StatusDot tone="warning">
                  <span className="capitalize">{member.status}</span>
                </StatusDot>
              )}
            </Link>
          )
        })
      )}
    </nav>
  )
}
