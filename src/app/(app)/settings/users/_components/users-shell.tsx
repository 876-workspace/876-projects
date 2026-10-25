'use client'

import type { ReactNode } from 'react'
import { useParams, useSearchParams } from 'next/navigation'

import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsFilterSelect } from '@/design-system/primitives/projects-filter-select'

import { USER_STATUS_OPTIONS, resolveUserStatus } from '../_lib/user-status.js'

export function UsersShell({
  list,
  children,
}: {
  list: ReactNode
  children: ReactNode
}) {
  const params = useParams()
  const searchParams = useSearchParams()
  const status = resolveUserStatus(searchParams.get('status'))
  const open =
    typeof params?.membershipId === 'string' && params.membershipId !== ''

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <ProjectsPageHeader
        title="Users"
        actions={
          <ProjectsFilterSelect
            ariaLabel="Filter by status"
            paramKey="status"
            defaultValue="active"
            value={status}
            options={USER_STATUS_OPTIONS.map((option) => ({
              value: option.value,
              label: option.label,
              href: `/settings/users?status=${option.value}`,
            }))}
          />
        }
      />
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
  )
}
