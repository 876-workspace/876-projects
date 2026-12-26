import { loadUsers } from '../_data.js'
import { UsersRail } from './users-rail.js'

export async function UsersRailData({ orgId }: { orgId: string }) {
  const { members } = await loadUsers(orgId)
  return <UsersRail members={members} />
}
