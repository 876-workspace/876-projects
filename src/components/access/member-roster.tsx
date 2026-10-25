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
                  <span className="text-sky-600 dark:text-sky-400">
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
                    <Badge variant="secondary" className="capitalize">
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

  return (
    <div className="876-card overflow-hidden">
      <Table>
        <TableHeader className="876-header-row">
          <TableRow>
            {['Member', 'Email', 'Position', 'Role', 'Status'].map((label) => (
              <TableHead key={label} className="px-5 py-3.5">
                {label}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.length === 0 ? (
            <TableRow>
              <TableCell colSpan={5} className="p-0">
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
                <TableCell className="group relative px-5 py-4">
                  <Link
                    href={href(member.id)}
                    aria-label={`View user ${memberName(member)}`}
                    className="focus-visible:ring-ring absolute inset-0 z-10 rounded-sm focus-visible:ring-2 focus-visible:outline-none"
                  />
                  <div className="flex items-center gap-3">
                    <MemberAvatar member={member} />
                    <div className="min-w-0">
                      <span className="text-[0.8125rem] font-medium text-sky-600 group-hover:text-sky-700 group-hover:underline dark:text-sky-400 dark:group-hover:text-sky-300">
                        {memberName(member)}
                      </span>
                      <p className="text-muted-foreground text-xs">
                        {member.email ?? `@${member.user_id}`}
                      </p>
                    </div>
                  </div>
                </TableCell>
                <TableCell className="text-muted-foreground px-5 py-4 text-[0.8125rem]">
                  {member.email ?? '—'}
                </TableCell>
                <TableCell className="text-muted-foreground px-5 py-4 text-[0.8125rem]">
                  {member.position ?? '—'}
                </TableCell>
                <TableCell className="px-5 py-4">
                  <Badge variant="outline">
                    {memberRoleLabel(member.role)}
                  </Badge>
                </TableCell>
                <TableCell className="px-5 py-4">
                  <Badge
                    variant={
                      member.status === 'active' ? 'secondary' : 'warning'
                    }
                    className="capitalize"
                  >
                    {member.status}
                  </Badge>
                </TableCell>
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
