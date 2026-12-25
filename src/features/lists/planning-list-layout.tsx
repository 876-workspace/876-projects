import type { ReactNode } from 'react'
import type { ListRows } from '@876/projects/contracts'
import type { ListScope } from '@876/projects/list-views'

import { ListViewScope } from './list-context'
import { loadList } from './load-list'

/** A planning list and its Manage views page share one set of views. */
export async function PlanningListLayout({
  resource,
  basePath,
  scope,
  children,
}: {
  resource: keyof ListRows
  basePath: string
  scope?: ListScope
  children: ReactNode
}) {
  return (
    <ListViewScope basePath={basePath} {...await loadList(resource, scope)}>
      {children}
    </ListViewScope>
  )
}
