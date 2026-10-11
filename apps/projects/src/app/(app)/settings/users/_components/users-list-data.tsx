import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

import { loadUsers } from '../_data'
import { UsersList } from './users-list'

export async function UsersListData({ orgId }: { orgId: string }) {
  const result = await loadUsers(orgId)
  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      {result.error ? (
        <ProjectsNotice
          title="Users could not be loaded"
          description={result.error.message}
        />
      ) : null}
      <UsersList members={result.members} />
    </div>
  )
}
