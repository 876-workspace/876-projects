'use client'

import { useMemo } from 'react'
import Link from 'next/link'
import { useParams, useSearchParams } from 'next/navigation'

import {
  ProjectsTable,
  ProjectsTableEmpty,
} from '@/design-system/data/projects-table'
import { ProjectsTableCard } from '@/design-system/data/projects-table-card'
import { ProjectsTableRow } from '@/design-system/data/projects-table-row'
import { StatusChip } from '@/design-system/data/status-dot'
import { useTableDensity } from '@/design-system/data/table-density'
import { TableDensityToggle } from '@/design-system/data/table-density-toggle'
import { ProjectsNativeSelect } from '@/design-system/primitives/projects-native-select'
import { memberName, memberRoleLabel } from '../_lib/member-utils.js'
import { resolveUserStatus } from '../_lib/user-status.js'
import type { OrgMember } from '@/types/users'

import { MemberAvatar } from './member-avatar.js'
import { MemberRoleActions } from './member-role-actions.js'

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
  const [density, setDensity] = useTableDensity('settings-users')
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
  const teamOptions = useMemo(() => {
    const teams = new Map<string, string>()
    for (const person of people)
      for (const team of person.teams) teams.set(team.id, team.name)
    return [...teams].sort((a, b) => a[1].localeCompare(b[1]))
  }, [people])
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
      <ProjectsTableCard
        title="Users"
        description={allActive ? 'All active' : undefined}
        action={
          filteredRows.length > 0 ? (
            <TableDensityToggle value={density} onChange={setDensity} />
          ) : undefined
        }
        toolbar={
          <form method="get" className="flex flex-wrap items-center gap-2">
            <input
              type="hidden"
              name="status"
              value={searchParams.get('status') ?? 'active'}
            />
            <ProjectsNativeSelect
              name="projects_access"
              aria-label="Projects access"
              defaultValue={accessFilter}
              onChange={(event) => event.currentTarget.form?.requestSubmit()}
            >
              <option value="all">Access: All</option>
              <option value="yes">Projects users</option>
              <option value="no">No Projects access</option>
            </ProjectsNativeSelect>
            <ProjectsNativeSelect
              name="member_type"
              aria-label="Type"
              defaultValue={typeFilter}
              onChange={(event) => event.currentTarget.form?.requestSubmit()}
            >
              <option value="all">All types</option>
              <option value="guest">Guests</option>
            </ProjectsNativeSelect>
            <ProjectsNativeSelect
              name="role"
              aria-label="Role"
              defaultValue={roleFilter}
              onChange={(event) => event.currentTarget.form?.requestSubmit()}
            >
              <option value="all">All roles</option>
              {[...new Set(members.map((member) => member.role))]
                .sort()
                .map((role) => (
                  <option key={role} value={role}>
                    {role}
                  </option>
                ))}
            </ProjectsNativeSelect>
            <ProjectsNativeSelect
              name="team"
              aria-label="Team"
              defaultValue={teamFilter}
              onChange={(event) => event.currentTarget.form?.requestSubmit()}
            >
              <option value="all">All Teams</option>
              {teamOptions.map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </ProjectsNativeSelect>
          </form>
        }
        footer={`${filteredRows.length} ${filteredRows.length === 1 ? 'user' : 'users'} in this view`}
      >
        <ProjectsTable
          caption="Users"
          density={density}
          columns={columns}
        >
          {filteredRows.length === 0 ? (
            <ProjectsTableEmpty colSpan={columns.length} title="No users" />
          ) : (
            filteredRows.map((member) => {
              const name = memberName(member)
              const projectsPerson = peopleByMembership.get(member.id)
              return (
                <ProjectsTableRow key={member.id} href={memberHref(member.id)}>
                  <td>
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
                  </td>
                  <td className="text-fg-muted text-small">
                    {member.position ?? '—'}
                  </td>
                  <td className="text-fg-muted text-small">
                    {memberRoleLabel(member.role)}
                  </td>
                  {!allActive ? (
                    <td>
                      {member.status === 'active' ? (
                        <span className="text-fg-muted text-small capitalize">
                          {member.status}
                        </span>
                      ) : (
                        <StatusChip tone="warning">
                          <span className="capitalize">{member.status}</span>
                        </StatusChip>
                      )}
                    </td>
                  ) : null}
                  <td className="text-fg-muted text-small">
                    {projectsPerson
                      ? projectsPerson.projectsAccess
                        ? 'Active'
                        : 'No access'
                      : 'Unavailable'}
                    {projectsPerson?.memberType === 'guest' ? ' · Guest' : ''}
                  </td>
                  <td className="text-fg-muted text-small">
                    {projectsPerson?.teams.length
                      ? projectsPerson.teams
                          .map((team) => `${team.name} (${team.role})`)
                          .join(', ')
                      : '—'}
                  </td>
                  <td className="text-fg-muted text-small">
                    {projectsPerson?.projects.length
                      ? projectsPerson.projects
                          .map((project) => `${project.name} (${project.role})`)
                          .join(', ')
                      : '—'}
                  </td>
                  {canManageMembers ? (
                    <td>
                      <MemberRoleActions
                        member={member}
                        isSelf={member.id === viewerMembershipId}
                      />
                    </td>
                  ) : null}
                </ProjectsTableRow>
              )
            })
          )}
        </ProjectsTable>
      </ProjectsTableCard>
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
                  ? 'bg-surface-2 flex items-center gap-3 rounded-[9px] px-2 py-2'
                  : 'hover:bg-surface-2 focus-visible:outline-info flex items-center gap-3 rounded-[9px] px-2 py-2 focus-visible:outline-2 focus-visible:outline-offset-2'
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
                <StatusChip tone="warning">
                  <span className="capitalize">{member.status}</span>
                </StatusChip>
              )}
            </Link>
          )
        })
      )}
    </nav>
  )
}
