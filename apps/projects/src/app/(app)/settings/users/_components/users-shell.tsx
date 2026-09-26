'use client'

import type { ReactNode } from 'react'
import { useSearchParams } from 'next/navigation'
import { ListDetailShell, useListDetailRoute } from '@876/ui/list-detail-shell'
import { Page } from '@876/ui/page'
import { ResourceToolbar } from '@876/ui/resource-toolbar'
import { StatusFilterHeading } from '@876/ui/status-filter-heading'

import { USER_STATUS_OPTIONS, resolveUserStatus } from '../_lib/user-status'

export function UsersShell({
  list,
  children,
}: {
  list: ReactNode
  children: ReactNode
}) {
  const { open } = useListDetailRoute()
  const searchParams = useSearchParams()
  const status = resolveUserStatus(searchParams.get('status'))

  return (
    <Page className="h-full min-h-0">
      <ListDetailShell
        open={open}
        toolbar={
          <ResourceToolbar
            title="Users"
            titleFilter={
              <StatusFilterHeading
                label="Users"
                value={status}
                options={USER_STATUS_OPTIONS}
                defaultValue="active"
              />
            }
            refresh
          />
        }
        list={list}
        detail={children}
      />
    </Page>
  )
}
