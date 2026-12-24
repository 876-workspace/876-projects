// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'

import type { OrgMember } from '@/types/users'
import { UsersList } from './users-list.js'

const route = vi.hoisted(() => ({
  membershipId: null as string | null,
  status: null as string | null,
  projectsAccess: null as string | null,
  memberType: null as string | null,
  role: null as string | null,
  team: null as string | null,
}))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  useParams: () =>
    route.membershipId ? { membershipId: route.membershipId } : {},
  useSearchParams: () =>
    new URLSearchParams(
      Object.entries({
        status: route.status,
        projects_access: route.projectsAccess,
        member_type: route.memberType,
        role: route.role,
        team: route.team,
      })
        .filter((entry): entry is [string, string] => entry[1] !== null)
        .map(([key, value]) => `${key}=${value}`)
        .join('&')
    ),
}))

function member(overrides: Partial<OrgMember> = {}): OrgMember {
  return {
    object: 'organization_member',
    id: 'mem_1',
    user_id: 'usr_1',
    role: 'member',
    role_id: null,
    position: 'Support lead',
    status: 'active',
    first_name: 'Ada',
    last_name: 'Lovelace',
    email: 'ada@example.com',
    avatar: null,
    created_at: 1_700_000_000,
    ...overrides,
  }
}

describe('UsersList', () => {
  beforeEach(() => {
    route.membershipId = null
    route.status = null
    route.projectsAccess = null
    route.memberType = null
    route.role = null
    route.team = null
  })
  it('shows Projects access and Team roles from the Projects projection', () => {
    render(
      <UsersList
        members={[member()]}
        people={[
          {
            membershipId: 'mem_1',
            projectsAccess: true,
            memberType: 'guest',
            teams: [
              {
                id: 'team_1',
                name: 'Platform',
                key: 'PLAT',
                role: 'member',
                sources: [],
              },
            ],
            projects: [{ id: 'p1', name: 'Launch', role: 'editor' }],
          },
        ]}
      />
    )
    expect(
      screen.getByRole('columnheader', { name: 'Projects access' })
    ).toBeInTheDocument()
    expect(screen.getByText('Active · Guest')).toBeInTheDocument()
    expect(screen.getByText('Platform (member)')).toBeInTheDocument()
    expect(
      screen.getByRole('columnheader', { name: 'Project collaborations' })
    ).toBeInTheDocument()
    expect(screen.getByText('Launch (editor)')).toBeInTheDocument()
  })
  it('filters by Projects access and Team without changing Core roster ownership', () => {
    route.projectsAccess = 'yes'
    route.team = 'team_1'
    render(
      <UsersList
        members={[
          member(),
          member({
            id: 'mem_2',
            user_id: 'usr_2',
            first_name: 'Grace',
            last_name: 'Hopper',
          }),
        ]}
        people={[
          {
            membershipId: 'mem_1',
            projectsAccess: true,
            memberType: 'member',
            teams: [
              {
                id: 'team_1',
                name: 'Platform',
                key: 'PLAT',
                role: 'member',
                sources: [],
              },
            ],
            projects: [{ id: 'p1', name: 'Launch', role: 'editor' }],
          },
          {
            membershipId: 'mem_2',
            projectsAccess: true,
            memberType: 'member',
            teams: [
              {
                id: 'team_2',
                name: 'Console',
                key: 'CON',
                role: 'owner',
                sources: [],
              },
            ],
            projects: [],
          },
        ]}
      />
    )
    expect(screen.getByText('Ada Lovelace')).toBeInTheDocument()
    expect(screen.queryByText('Grace Hopper')).toBeNull()
  })
  it('shows only active members when the status param is absent', () => {
    render(
      <UsersList
        members={[
          member(),
          member({
            id: 'mem_2',
            first_name: 'Grace',
            last_name: 'Hopper',
            status: 'suspended',
          }),
        ]}
      />
    )
    expect(screen.getByText('Ada Lovelace')).toBeInTheDocument()
    expect(screen.queryByText('Grace Hopper')).toBeNull()
  })
  it('narrows rows by status', () => {
    route.status = 'suspended'
    render(
      <UsersList
        members={[
          member(),
          member({
            id: 'mem_2',
            first_name: 'Grace',
            last_name: 'Hopper',
            status: 'suspended',
          }),
        ]}
      />
    )
    expect(screen.queryByText('Ada Lovelace')).toBeNull()
    expect(screen.getByText('Grace Hopper')).toBeInTheDocument()
  })
  it('shows every row for the all status', () => {
    route.status = 'all'
    render(
      <UsersList
        members={[
          member(),
          member({
            id: 'mem_2',
            first_name: 'Grace',
            last_name: 'Hopper',
            status: 'suspended',
          }),
        ]}
      />
    )
    expect(screen.getByText('Ada Lovelace')).toBeInTheDocument()
    expect(screen.getByText('Grace Hopper')).toBeInTheDocument()
  })
})
