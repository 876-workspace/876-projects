import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

import { loadProjectsPeople, loadUsers } from '../_data.js'
import { UsersList } from './users-list.js'

export async function UsersListData({ orgId, userId }: { orgId: string; userId: string }) {
  const result = await loadUsers(orgId)
  const peopleResult = await loadProjectsPeople(orgId, userId, result.members)
  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      {result.error ? (
        <ProjectsNotice
          title="Users could not be loaded"
          description={result.error.message}
        />
      ) : null}
      {peopleResult.error ? (
        <ProjectsNotice title="Projects access could not be loaded" description={peopleResult.error.message} />
      ) : null}
      <UsersList members={result.members} people={peopleResult.people} />
    </div>
  )
}
