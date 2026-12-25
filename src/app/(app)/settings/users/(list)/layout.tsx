import type { ReactNode } from 'react'

import { ListViewScope } from '@/features/lists/list-context'
import { loadList } from '@/features/lists/load-list'

export default async function UsersListLayout({
  children,
}: {
  children: ReactNode
}) {
  const setup = await loadList('projects.users')
  return (
    <ListViewScope {...setup} basePath="/settings/users">
      {children}
    </ListViewScope>
  )
}
