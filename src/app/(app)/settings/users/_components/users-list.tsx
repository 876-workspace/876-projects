'use client'

import { useEffect, useMemo } from 'react'
import Link from 'next/link'
import { useParams, useSearchParams } from 'next/navigation'

import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/design-system/data/card'
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/design-system/data/table'
import { Empty, EmptyHeader, EmptyTitle } from '@/design-system/data/empty'
import { Badge } from '@/design-system/primitives/badge'
import { RecordTableRow } from '@/components/patterns/record-table-row'
import { useListDensity } from '@/components/patterns/density-control'
import { memberName, memberRoleLabel } from '../_lib/member-utils.js'
import { resolveUserStatus } from '../_lib/user-status.js'
import type { OrgMember } from '@/types/users'

import { MemberAvatar } from './member-avatar.js'
import { MemberRoleActions } from './member-role-actions.js'
import { useUsersToolbar } from './users-shell.js'

function memberHref(id: string): string {
  return `/settings/users/${encodeURIComponent(id)}`
}

type PeopleRow = {
  membershipId: string
  projectsAccess: boolean
  memberType: 'member' | 'guest' | 'unknown'
  teams: Array<{
    id: string
    name: string
    key: string
    role: string
    sources: { sourceType: string; sourceId: string }[]
  }>
  projects: Array<{ id: string; name: string; role: string }>
}

export function UsersList({
  members,
  people = [],
  canManageMembers = false,
  viewerMembershipId = null,
}: {
  members: OrgMember[]
  people?: PeopleRow[]
  canManageMembers?: boolean
  viewerMembershipId?: string | null
}) {
  const params = useParams()
  const searchParams = useSearchParams()
  const toolbar = useUsersToolbar()
  const [fallbackDensity] = useListDensity('settings-users')
  const density = toolbar?.density ?? fallbackDensity
  const peopleByMembership = useMemo(
    () => new Map(people.map((person) => [person.membershipId, person])),
    [people]
  )
  const selectedId =
    typeof params?.membershipId === 'string' ? params.membershipId : null
  const status = resolveUserStatus(searchParams.get('status'))
  const accessFilter = searchParams.get('projects_access') ?? 'all'
  const typeFilter = searchParams.get('member_type') ?? 'all'
  const roleFilter = searchParams.get('role') ?? 'all'
  const teamFilter = searchParams.get('team') ?? 'all'
  const roleOptions = useMemo(
    () => [...new Set(members.map((member) => member.role))].sort(),
    [members]
  )
  const teamOptions = useMemo(() => {
    const teams = new Map<string, string>()
    for (const person of people)
      for (const team of person.teams) teams.set(team.id, team.name)
    return [...teams].sort((a, b) => a[1].localeCompare(b[1]))
  }, [people])
  const registerFilterOptions = toolbar?.registerFilterOptions
  useEffect(() => {
    registerFilterOptions?.(roleOptions, teamOptions)
  }, [registerFilterOptions, roleOptions, teamOptions])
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
  const filteredRows = useMemo(
    () =>
      rows.filter((member) => {
        const person = peopleByMembership.get(member.id)
        if (accessFilter === 'yes' && !person?.projectsAccess) return false
        if (accessFilter === 'no' && (!person || person.projectsAccess))
          return false
        if (typeFilter === 'guest' && person?.memberType !== 'guest')
          return false
        if (roleFilter !== 'all' && member.role !== roleFilter) return false
        if (
          teamFilter !== 'all' &&
          !person?.teams.some((team) => team.id === teamFilter)
        )
          return false
        return true
      }),
    [rows, peopleByMembership, accessFilter, typeFilter, roleFilter, teamFilter]
  )

  if (!selectedId) {
    const allActive =
      filteredRows.length >= 2 &&
      filteredRows.every((member) => member.status === 'active')
    const columns = [
      { key: 'member', header: 'Member' },
      { key: 'position', header: 'Position' },
      { key: 'role', header: 'Organization role' },
      ...(!allActive ? [{ key: 'status', header: 'Status' }] : []),
      { key: 'projectsAccess', header: 'Projects access' },
      { key: 'teams', header: 'Teams' },
      { key: 'projects', header: 'Project collaborations' },
      ...(canManageMembers ? [{ key: 'actions', header: 'Manage' }] : []),
    ]
    return (
      <Card>
        <CardHeader>
          <CardTitle>Users</CardTitle>
          {allActive ? <CardDescription>All active</CardDescription> : null}
        </CardHeader>
        <CardContent className="px-0">
          <Table density={density}>
            <TableCaption className="sr-only">Users</TableCaption>
            <TableHeader>
              <TableRow>
                {columns.map((column) => (
                  <TableHead key={column.key}>{column.header}</TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredRows.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={columns.length} className="py-8">
                    <Empty>
                      <EmptyHeader>
                        <EmptyTitle>No users</EmptyTitle>
                      </EmptyHeader>
                    </Empty>
                  </TableCell>
                </TableRow>
              ) : (
                filteredRows.map((member) => {
                  const name = memberName(member)
                  const projectsPerson = peopleByMembership.get(member.id)
                  return (
                    <RecordTableRow
                      key={member.id}
                      href={memberHref(member.id)}
                    >
                      <TableCell>
                        <div className="flex items-center gap-3">
                          <MemberAvatar member={member} />
                          <div className="min-w-0">
                            <Link
                              href={memberHref(member.id)}
                              aria-label={`View user ${name}`}
                              className="text-fg focus-visible:outline-info text-body block truncate rounded-sm font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
                            >
                              {name}
                            </Link>
                            <p className="text-fg-muted text-caption truncate">
                              {member.email ?? `@${member.user_id}`}
                            </p>
                          </div>
                        </div>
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
                            <Badge tone="warning">
                              <span className="capitalize">
                                {member.status}
                              </span>
                            </Badge>
                          )}
                        </TableCell>
                      ) : null}
                      <TableCell className="text-fg-muted text-small">
                        {projectsPerson
                          ? projectsPerson.projectsAccess
                            ? 'Active'
                            : 'No access'
                          : 'Unavailable'}
                        {projectsPerson?.memberType === 'guest'
                          ? ' · Guest'
                          : ''}
                      </TableCell>
                      <TableCell className="text-fg-muted text-small">
                        {projectsPerson?.teams.length
                          ? projectsPerson.teams
                              .map((team) => `${team.name} (${team.role})`)
                              .join(', ')
                          : '—'}
                      </TableCell>
                      <TableCell className="text-fg-muted text-small">
                        {projectsPerson?.projects.length
                          ? projectsPerson.projects
                              .map(
                                (project) =>
                                  `${project.name} (${project.role})`
                              )
                              .join(', ')
                          : '—'}
                      </TableCell>
                      {canManageMembers ? (
                        <TableCell>
                          <MemberRoleActions
                            member={member}
                            isSelf={member.id === viewerMembershipId}
                          />
                        </TableCell>
                      ) : null}
                    </RecordTableRow>
                  )
                })
              )}
            </TableBody>
          </Table>
        </CardContent>
        <CardFooter className="text-fg-muted text-caption">
          {`${filteredRows.length} ${filteredRows.length === 1 ? 'user' : 'users'} in this view`}
        </CardFooter>
      </Card>
    )
  }

  return (
    <nav aria-label="Users" className="flex min-w-0 flex-col gap-0.5">
      {filteredRows.length === 0 ? (
        <p className="text-fg-muted text-small py-12 text-center">
          No users match this view
        </p>
      ) : (
        filteredRows.map((member) => {
          const selected = member.id === selectedId
          return (
            <Link
              key={member.id}
              href={memberHref(member.id)}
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
