import { adminRequest } from '../request.js'
import type { AdminRuntime } from '../runtime.js'

export type AdminOrgGroup = {
  object: 'org_group'
  id: string
  organization_id: string
  name: string
  description: string | null
  status: string
  deleted_at: number | null
  deleted_by: string | null
  deletion_reason: string | null
  created_at: number
  updated_at: number
}

export type AdminOrgGroupMember = {
  object: 'org_group_member'
  id: string
  group_id: string
  membership_id: string
  user_id: string | null
  added_by: string | null
  created_at: number
}

export type AdminOrgGroupAppAssignment = {
  object: 'org_group_app_assignment'
  id: string
  group_id: string
  app_id: string
  app_role_id: string
  created_by: string | null
  created_at: number
}

export type AdminAppAccessExplainSource = {
  type: 'direct' | 'group'
  group_id?: string | null
  role_id: string
  permissions: string[]
}

export type AdminAppAccessExplain = {
  object: 'app_access_explain'
  organization_id: string
  membership_id: string
  app_id: string
  entitled: boolean
  assigned: boolean
  permissions: string[]
  sources: AdminAppAccessExplainSource[]
  denies: string[]
}

type ListResponse<T> = {
  object: 'list'
  data: T[]
  has_more: boolean
  url: string
  total_count?: number | null
}

type GroupCreate = {
  name: string
  description?: string | null
  status?: 'active' | 'archived'
}

type GroupUpdate = {
  name?: string
  description?: string | null
  status?: 'active' | 'archived'
}

/** Enterprise groups at operator authority. Groups are IAM objects only. */
export function createAdminGroupsResource(runtime: AdminRuntime) {
  const members = {
    list(orgId: string, groupId: string) {
      return adminRequest<ListResponse<AdminOrgGroupMember>>(runtime, {
        method: 'GET',
        path: `/organizations/${orgId}/groups/${groupId}/members`,
      })
    },
    add(orgId: string, groupId: string, body: { membership_id: string }) {
      return adminRequest<AdminOrgGroupMember>(runtime, {
        method: 'POST',
        path: `/organizations/${orgId}/groups/${groupId}/members`,
        body,
      })
    },
    remove(orgId: string, groupId: string, membershipId: string) {
      return adminRequest<{ object: 'org_group_member'; id: string; deleted: true }>(runtime, {
        method: 'DELETE',
        path: `/organizations/${orgId}/groups/${groupId}/members/${membershipId}`,
      })
    },
  }

  const apps = {
    list(orgId: string, groupId: string) {
      return adminRequest<ListResponse<AdminOrgGroupAppAssignment>>(runtime, {
        method: 'GET',
        path: `/organizations/${orgId}/groups/${groupId}/apps`,
      })
    },
    assign(orgId: string, groupId: string, body: { app_id: string; app_role_id: string }) {
      return adminRequest<AdminOrgGroupAppAssignment>(runtime, {
        method: 'POST',
        path: `/organizations/${orgId}/groups/${groupId}/apps`,
        body,
      })
    },
    remove(orgId: string, groupId: string, appId: string) {
      return adminRequest<{ object: 'org_group_app_assignment'; id: string; deleted: true }>(
        runtime,
        {
          method: 'DELETE',
          path: `/organizations/${orgId}/groups/${groupId}/apps/${appId}`,
        }
      )
    },
  }

  const groups = {
    list(orgId: string, query: { status?: 'active' | 'archived' } = {}) {
      return adminRequest<ListResponse<AdminOrgGroup>>(runtime, {
        method: 'GET',
        path: `/organizations/${orgId}/groups`,
        query: { status: query.status },
      })
    },
    create(orgId: string, body: GroupCreate) {
      return adminRequest<AdminOrgGroup>(runtime, {
        method: 'POST',
        path: `/organizations/${orgId}/groups`,
        body,
      })
    },
    retrieve(orgId: string, groupId: string) {
      return adminRequest<AdminOrgGroup>(runtime, {
        method: 'GET',
        path: `/organizations/${orgId}/groups/${groupId}`,
      })
    },
    update(orgId: string, groupId: string, body: GroupUpdate) {
      return adminRequest<AdminOrgGroup>(runtime, {
        method: 'PATCH',
        path: `/organizations/${orgId}/groups/${groupId}`,
        body,
      })
    },
    delete(orgId: string, groupId: string) {
      return adminRequest<{ object: 'org_group'; id: string; deleted: true }>(runtime, {
        method: 'DELETE',
        path: `/organizations/${orgId}/groups/${groupId}`,
      })
    },
    members,
    apps,
  }

  return { groups }
}
