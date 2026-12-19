'use client'

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { useParams, useRouter, useSearchParams } from 'next/navigation'

import {
  DensityControl,
  useListDensity,
} from '@/components/patterns/density-control'
import {
  ActiveFilterChips,
  FilterField,
  ListFilterMenu,
  ListMenuButton,
  type ActiveFilterChip,
} from '@/components/patterns/list-filter-menu'
import { PageHeader } from '@/design-system/adaptive/page-header/page-header'
import type { TableDensity } from '@/design-system/data/table-density'
import { ViewHeading } from '@/design-system/data/view-heading'
import { NativeSelect } from '@/design-system/forms/native-select'
import type { ViewPreference } from '@/lib/personalization/views'

import { USER_STATUS_OPTIONS, resolveUserStatus } from '../_lib/user-status.js'

const BASE_PATH = '/settings/users'
const FILTER_PARAMS = [
  'projects_access',
  'member_type',
  'role',
  'team',
] as const

const ACCESS_LABELS: Record<string, string> = {
  yes: 'Projects users',
  no: 'No Projects access',
}

const TYPE_LABELS: Record<string, string> = {
  guest: 'Guests',
}

type UsersToolbarContextValue = {
  status: string
  density: TableDensity
  setDensity: (next: TableDensity) => void
  registerFilterOptions: (
    roles: readonly string[],
    teams: readonly [string, string][]
  ) => void
}

const UsersToolbarContext = createContext<UsersToolbarContextValue | null>(null)

export function useUsersToolbar() {
  return useContext(UsersToolbarContext)
}

export function UsersShell({
  list,
  children,
  preferredStatus = 'active',
  statusPreference,
}: {
  list: ReactNode
  children: ReactNode
  preferredStatus?: string
  statusPreference?: ViewPreference
}) {
  const router = useRouter()
  const params = useParams()
  const searchParams = useSearchParams()
  const [density, setDensity] = useListDensity('settings-users')
  const [roleOptions, setRoleOptions] = useState<string[]>([])
  const [teamOptions, setTeamOptions] = useState<Array<[string, string]>>([])

  const registerFilterOptions = useCallback(
    (roles: readonly string[], teams: readonly [string, string][]) => {
      setRoleOptions((prev) =>
        prev.length === roles.length && prev.every((r, i) => r === roles[i])
          ? prev
          : [...roles]
      )
      setTeamOptions((prev) =>
        prev.length === teams.length &&
        prev.every(
          ([id, name], i) => id === teams[i]?.[0] && name === teams[i]?.[1]
        )
          ? prev
          : [...teams]
      )
    },
    []
  )

  const explicitStatus = searchParams.get('status')
  const status = resolveUserStatus(
    explicitStatus !== null ? explicitStatus : preferredStatus
  )
  const accessFilter = searchParams.get('projects_access') ?? 'all'
  const typeFilter = searchParams.get('member_type') ?? 'all'
  const roleFilter = searchParams.get('role') ?? 'all'
  const teamFilter = searchParams.get('team') ?? 'all'
  const open =
    typeof params?.membershipId === 'string' && params.membershipId !== ''

  function hrefWith(updates: Record<string, string | null>): string {
    const next = new URLSearchParams(searchParams.toString())
    for (const [key, value] of Object.entries(updates)) {
      if (!value || value === 'all') next.delete(key)
      else next.set(key, value)
    }
    const qs = next.toString()
    return qs ? `${BASE_PATH}?${qs}` : BASE_PATH
  }

  function updateFilter(param: (typeof FILTER_PARAMS)[number], value: string) {
    router.push(hrefWith({ [param]: value === 'all' ? null : value }))
  }

  const clearHref = hrefWith({
    projects_access: null,
    member_type: null,
    role: null,
    team: null,
  })

  const chips: ActiveFilterChip[] = []
  if (accessFilter !== 'all') {
    chips.push({
      id: 'projects_access',
      field: 'Projects access',
      value: ACCESS_LABELS[accessFilter] ?? accessFilter,
      removeHref: hrefWith({ projects_access: null }),
      removeLabel: 'Remove projects access filter',
    })
  }
  if (typeFilter !== 'all') {
    chips.push({
      id: 'member_type',
      field: 'Type',
      value: TYPE_LABELS[typeFilter] ?? typeFilter,
      removeHref: hrefWith({ member_type: null }),
      removeLabel: 'Remove type filter',
    })
  }
  if (roleFilter !== 'all') {
    chips.push({
      id: 'role',
      field: 'Role',
      value: roleFilter,
      removeHref: hrefWith({ role: null }),
      removeLabel: 'Remove role filter',
    })
  }
  if (teamFilter !== 'all') {
    const teamLabel =
      teamOptions.find(([id]) => id === teamFilter)?.[1] ?? teamFilter
    chips.push({
      id: 'team',
      field: 'Team',
      value: teamLabel,
      removeHref: hrefWith({ team: null }),
      removeLabel: 'Remove team filter',
    })
  }

  const allRoles =
    roleFilter !== 'all' && !roleOptions.includes(roleFilter)
      ? [roleFilter, ...roleOptions]
      : roleOptions

  const contextValue = useMemo<UsersToolbarContextValue>(
    () => ({ status, density, setDensity, registerFilterOptions }),
    [status, density, setDensity, registerFilterOptions]
  )

  return (
    <UsersToolbarContext.Provider value={contextValue}>
      <div className="flex min-w-0 flex-col">
        <div className={open ? 'hidden lg:block' : undefined}>
          <PageHeader.Root>
            <PageHeader.Title>
              
              <ViewHeading
                titleDropdown
                label="Users"
                basePath={BASE_PATH}
                resource="users.status"
                initialPreference={statusPreference}
                value={status}
                views={USER_STATUS_OPTIONS}
              />
            
            </PageHeader.Title>
            <PageHeader.Controls>
              {
              <>
                <ListFilterMenu
                  label="Filter"
                  activeCount={chips.length}
                  clearHref={chips.length > 0 ? clearHref : undefined}
                >
                  <FilterField
                    label="Projects access"
                    htmlFor="users-filter-access"
                  >
                    <NativeSelect
                      id="users-filter-access"
                      aria-label="Projects access"
                      value={accessFilter}
                      onChange={(event) =>
                        updateFilter('projects_access', event.target.value)
                      }
                      className="w-full"
                    >
                      <option value="all">Access: All</option>
                      <option value="yes">Projects users</option>
                      <option value="no">No Projects access</option>
                    </NativeSelect>
                  </FilterField>

                  <FilterField label="Type" htmlFor="users-filter-type">
                    <NativeSelect
                      id="users-filter-type"
                      aria-label="Type"
                      value={typeFilter}
                      onChange={(event) =>
                        updateFilter('member_type', event.target.value)
                      }
                      className="w-full"
                    >
                      <option value="all">All types</option>
                      <option value="guest">Guests</option>
                    </NativeSelect>
                  </FilterField>

                  <FilterField label="Role" htmlFor="users-filter-role">
                    <NativeSelect
                      id="users-filter-role"
                      aria-label="Role"
                      value={roleFilter}
                      onChange={(event) =>
                        updateFilter('role', event.target.value)
                      }
                      className="w-full"
                    >
                      <option value="all">All roles</option>
                      {allRoles.map((role) => (
                        <option key={role} value={role}>
                          {role}
                        </option>
                      ))}
                    </NativeSelect>
                  </FilterField>

                  <FilterField label="Team" htmlFor="users-filter-team">
                    <NativeSelect
                      id="users-filter-team"
                      aria-label="Team"
                      value={teamFilter}
                      onChange={(event) =>
                        updateFilter('team', event.target.value)
                      }
                      className="w-full"
                    >
                      <option value="all">All Teams</option>
                      {teamOptions.map(([id, name]) => (
                        <option key={id} value={id}>
                          {name}
                        </option>
                      ))}
                    </NativeSelect>
                  </FilterField>
                </ListFilterMenu>

                {!open ? (
                  <ListMenuButton label="Display" contentClassName="w-60">
                    <div className="flex flex-col gap-1.5">
                      <span className="text-fg-muted text-caption font-medium">
                        Density
                      </span>
                      <DensityControl value={density} onChange={setDensity} />
                    </div>
                  </ListMenuButton>
                ) : null}
              </>
            }
              {
              chips.length > 0 ? (
                <ActiveFilterChips chips={chips} clearHref={clearHref} />
              ) : undefined
            }
            </PageHeader.Controls>
          </PageHeader.Root>
        </div>
        <div
          className={
            open
              ? 'grid min-w-0 gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]'
              : 'min-w-0'
          }
        >
          <div className={open ? 'hidden min-w-0 lg:block' : 'min-w-0'}>
            {list}
          </div>
          {open ? <div className="min-w-0">{children}</div> : null}
        </div>
      </div>
    </UsersToolbarContext.Provider>
  )
}
