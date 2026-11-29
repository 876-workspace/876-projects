'use client'

import Link from 'next/link'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/components/avatar'
import { Badge } from '@/components/ui/components/badge'
import { Empty, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/components/empty'
import { Mail, Users } from '@/components/ui/icons'
import {
  ListPane,
  ListPaneBody,
  ListPaneEmpty,
  ListPaneItem,
} from '@/components/ui/components/list-pane'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/components/table'
import { memberInitials, memberName, memberRoleLabel } from './member-utils.js'
import type { OrgMember } from './member-types.js'

type Props = {
  baseHref: string
  rows: readonly OrgMember[]
  selectedId: string | null
  emptyTitle?: string
}

export function MemberRoster({
  baseHref,
  rows,
  selectedId,
  emptyTitle = 'No users',
}: Props) {
  const href = (id: string) => `${baseHref}/${encodeURIComponent(id)}`
  if (selectedId)
    return (
      <ListPane>
        <ListPaneBody>
          {rows.length === 0 ? (
            <ListPaneEmpty>No users match this view</ListPaneEmpty>
          ) : (
            rows.map((member) => (
              <ListPaneItem
                key={member.id}
                href={href(member.id)}
                label={`View user ${memberName(member)}`}
                selected={member.id === selectedId}
                leading={<MemberAvatar member={member} />}
                title={
                  <span className="text-fg">
                    {memberName(member)}
                  </span>
                }
                subtitle={
                  member.email ? (
                    <span className="inline-flex items-center gap-1.5 truncate">
                      <Mail className="size-3 shrink-0" aria-hidden />
                      <span className="truncate">{member.email}</span>
                    </span>
                  ) : (
                    (member.position ?? memberRoleLabel(member.role))
                  )
                }
                trailing={
                  member.status === 'active' ? null : (
                    <Badge tone="warning" className="capitalize">
                      {member.status}
                    </Badge>
                  )
                }
              />
            ))
          )}
        </ListPaneBody>
      </ListPane>
    )

  const allActive =
    rows.length >= 2 && rows.every((member) => member.status === 'active')
  const headers = [
    'Member',
    'Email',
    'Position',
    'Role',
    ...(!allActive ? ['Status'] : []),
  ]

  return (
    <div className="ds-card overflow-hidden">
      {allActive ? (
        <p className="text-fg-muted text-caption border-divider border-b px-4 py-2">
          All active
        </p>
      ) : null}
      <Table>
        <TableHeader>
          <TableRow>
            {headers.map((label) => (
              <TableHead key={label}>{label}</TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.length === 0 ? (
            <TableRow>
              <TableCell colSpan={headers.length} className="p-0">
                <Empty>
                  <EmptyHeader>
                    <EmptyMedia variant="icon">
                      <Users />
                    </EmptyMedia>
                    <EmptyTitle>{emptyTitle}</EmptyTitle>
                  </EmptyHeader>
                </Empty>
              </TableCell>
            </TableRow>
          ) : (
            rows.map((member) => (
              <TableRow key={member.id}>
                <TableCell className="group relative">
                  <Link
                    href={href(member.id)}
                    aria-label={`View user ${memberName(member)}`}
                    className="focus-visible:ring-ring absolute inset-0 z-10 rounded-sm focus-visible:ring-2 focus-visible:outline-none"
                  />
                  <div className="flex items-center gap-3">
                    <MemberAvatar member={member} />
                    <div className="min-w-0">
                      <span className="text-fg text-body font-medium group-hover:underline">
                        {memberName(member)}
                      </span>
                      <p className="text-fg-muted text-caption">
                        {member.email ?? `@${member.user_id}`}
                      </p>
                    </div>
                  </div>
                </TableCell>
                <TableCell className="text-fg-muted text-small">
                  {member.email ?? '—'}
                </TableCell>
                <TableCell className="text-fg-muted text-small">
                  {member.position ?? '—'}
                </TableCell>
                <TableCell className="text-fg-muted text-small">
                  {memberRoleLabel(member.role)}
                </TableCell>
                {!allActive ? (
                  <TableCell>
                    {member.status === 'active' ? (
                      <span className="text-fg-muted text-small capitalize">
                        {member.status}
                      </span>
                    ) : (
                      <Badge tone="warning" className="capitalize">
                        {member.status}
                      </Badge>
                    )}
                  </TableCell>
                ) : null}
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>
    </div>
  )
}

function MemberAvatar({ member }: { member: OrgMember }) {
  return (
    <Avatar className="size-8 shrink-0">
      <AvatarImage src={member.avatar ?? undefined} alt="" />
      <AvatarFallback className="text-xs">
        {memberInitials(member)}
      </AvatarFallback>
    </Avatar>
  )
}
