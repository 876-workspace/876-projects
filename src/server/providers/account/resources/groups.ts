import { sendAuthRequest } from '@876/projects/shared/account/request'
import type { SdkRuntime } from '@876/projects/shared/account/request'
import type { RequestOptions, Result } from '@876/projects/shared/account/types/api'
import {
  sdk876DeletedOrgGroupAppAssignmentSchema,
  sdk876DeletedOrgGroupMemberSchema,
  sdk876DeletedOrgGroupSchema,
  sdk876OrgGroupAppAssignParamsSchema,
  sdk876OrgGroupAppAssignmentListSchema,
  sdk876OrgGroupAppAssignmentSchema,
  sdk876OrgGroupCreateParamsSchema,
  sdk876OrgGroupListSchema,
  sdk876OrgGroupMemberAddParamsSchema,
  sdk876OrgGroupMemberListSchema,
  sdk876OrgGroupMemberSchema,
  sdk876OrgGroupSchema,
  sdk876OrgGroupUpdateParamsSchema,
  type DeletedOrgGroup,
  type DeletedOrgGroupAppAssignment,
  type DeletedOrgGroupMember,
  type OrgGroup,
  type OrgGroupAppAssignParams,
  type OrgGroupAppAssignment,
  type OrgGroupAppAssignmentList,
  type OrgGroupCreateParams,
  type OrgGroupList,
  type OrgGroupMember,
  type OrgGroupMemberAddParams,
  type OrgGroupMemberList,
  type OrgGroupUpdateParams,
} from '@876/projects/shared/account/types/groups'
import { validateParams } from '@876/projects/shared/account/validation'

/**
 * Enterprise groups — IAM objects that confer app access only through
 * explicit group app assignments. Departments and positions never grant
 * app access. Reads require active organization membership; group CRUD and
 * membership writes require `members:manage`; app assignment writes require
 * `apps:assign`.
 */
export function createGroupsResources(runtime: SdkRuntime) {
  const members = {
    /**
     * Lists the members of one group.
     *
     * @see GET /organizations/{org_id}/groups/{group_id}/members
     */
    list(
      orgId: string,
      groupId: string,
      requestOptions?: RequestOptions
    ): Promise<Result<OrgGroupMemberList>> {
      return sendAuthRequest(
        runtime,
        'GET',
        `/organizations/${encodeURIComponent(orgId)}/groups/${encodeURIComponent(groupId)}/members`,
        undefined,
        sdk876OrgGroupMemberListSchema,
        requestOptions
      )
    },

    /**
     * Adds an active organization member to a group. Requires `members:manage`.
     *
     * @see POST /organizations/{org_id}/groups/{group_id}/members
     */
    add(
      orgId: string,
      groupId: string,
      params: OrgGroupMemberAddParams,
      requestOptions?: RequestOptions
    ): Promise<Result<OrgGroupMember>> {
      const validation = validateParams(
        sdk876OrgGroupMemberAddParamsSchema,
        params
      )
      if (validation.error) return Promise.resolve(validation)

      return sendAuthRequest(
        runtime,
        'POST',
        `/organizations/${encodeURIComponent(orgId)}/groups/${encodeURIComponent(groupId)}/members`,
        validation.data,
        sdk876OrgGroupMemberSchema,
        requestOptions
      )
    },

    /**
     * Removes a member from a group. Requires `members:manage`. Access granted
     * through the group is revoked on the next permission resolution.
     *
     * @see DELETE /organizations/{org_id}/groups/{group_id}/members/{membership_id}
     */
    remove(
      orgId: string,
      groupId: string,
      membershipId: string,
      requestOptions?: RequestOptions
    ): Promise<Result<DeletedOrgGroupMember>> {
      return sendAuthRequest(
        runtime,
        'DELETE',
        `/organizations/${encodeURIComponent(orgId)}/groups/${encodeURIComponent(groupId)}/members/${encodeURIComponent(membershipId)}`,
        undefined,
        sdk876DeletedOrgGroupMemberSchema,
        requestOptions
      )
    },
  }

  const apps = {
    /**
     * Lists the app assignments of one group.
     *
     * @see GET /organizations/{org_id}/groups/{group_id}/apps
     */
    list(
      orgId: string,
      groupId: string,
      requestOptions?: RequestOptions
    ): Promise<Result<OrgGroupAppAssignmentList>> {
      return sendAuthRequest(
        runtime,
        'GET',
        `/organizations/${encodeURIComponent(orgId)}/groups/${encodeURIComponent(groupId)}/apps`,
        undefined,
        sdk876OrgGroupAppAssignmentListSchema,
        requestOptions
      )
    },

    /**
     * Assigns an entitled app to a group with one of the app's
     * organization roles. Requires `apps:assign`.
     *
     * @see POST /organizations/{org_id}/groups/{group_id}/apps
     */
    assign(
      orgId: string,
      groupId: string,
      params: OrgGroupAppAssignParams,
      requestOptions?: RequestOptions
    ): Promise<Result<OrgGroupAppAssignment>> {
      const validation = validateParams(
        sdk876OrgGroupAppAssignParamsSchema,
        params
      )
      if (validation.error) return Promise.resolve(validation)

      return sendAuthRequest(
        runtime,
        'POST',
        `/organizations/${encodeURIComponent(orgId)}/groups/${encodeURIComponent(groupId)}/apps`,
        validation.data,
        sdk876OrgGroupAppAssignmentSchema,
        requestOptions
      )
    },

    /**
     * Removes an app assignment from a group. Requires `apps:assign`.
     *
     * @see DELETE /organizations/{org_id}/groups/{group_id}/apps/{app_id}
     */
    remove(
      orgId: string,
      groupId: string,
      appId: string,
      requestOptions?: RequestOptions
    ): Promise<Result<DeletedOrgGroupAppAssignment>> {
      return sendAuthRequest(
        runtime,
        'DELETE',
        `/organizations/${encodeURIComponent(orgId)}/groups/${encodeURIComponent(groupId)}/apps/${encodeURIComponent(appId)}`,
        undefined,
        sdk876DeletedOrgGroupAppAssignmentSchema,
        requestOptions
      )
    },
  }

  const groups = {
    /**
     * Lists the groups of one organization.
     *
     * @see GET /organizations/{org_id}/groups
     */
    list(
      orgId: string,
      params: { status?: 'active' | 'archived' } = {},
      requestOptions?: RequestOptions
    ): Promise<Result<OrgGroupList>> {
      const query = new URLSearchParams()
      if (params.status) query.set('status', params.status)
      const suffix = query.size > 0 ? `?${query.toString()}` : ''

      return sendAuthRequest(
        runtime,
        'GET',
        `/organizations/${encodeURIComponent(orgId)}/groups${suffix}`,
        undefined,
        sdk876OrgGroupListSchema,
        requestOptions
      )
    },

    /**
     * Creates a group. Requires `members:manage`.
     *
     * @see POST /organizations/{org_id}/groups
     */
    create(
      orgId: string,
      params: OrgGroupCreateParams,
      requestOptions?: RequestOptions
    ): Promise<Result<OrgGroup>> {
      const validation = validateParams(
        sdk876OrgGroupCreateParamsSchema,
        params
      )
      if (validation.error) return Promise.resolve(validation)

      return sendAuthRequest(
        runtime,
        'POST',
        `/organizations/${encodeURIComponent(orgId)}/groups`,
        validation.data,
        sdk876OrgGroupSchema,
        requestOptions
      )
    },

    /**
     * Retrieves one group.
     *
     * @see GET /organizations/{org_id}/groups/{group_id}
     */
    retrieve(
      orgId: string,
      groupId: string,
      requestOptions?: RequestOptions
    ): Promise<Result<OrgGroup>> {
      return sendAuthRequest(
        runtime,
        'GET',
        `/organizations/${encodeURIComponent(orgId)}/groups/${encodeURIComponent(groupId)}`,
        undefined,
        sdk876OrgGroupSchema,
        requestOptions
      )
    },

    /**
     * Updates a group. Requires `members:manage`.
     *
     * @see PATCH /organizations/{org_id}/groups/{group_id}
     */
    update(
      orgId: string,
      groupId: string,
      params: OrgGroupUpdateParams,
      requestOptions?: RequestOptions
    ): Promise<Result<OrgGroup>> {
      const validation = validateParams(
        sdk876OrgGroupUpdateParamsSchema,
        params
      )
      if (validation.error) return Promise.resolve(validation)

      return sendAuthRequest(
        runtime,
        'PATCH',
        `/organizations/${encodeURIComponent(orgId)}/groups/${encodeURIComponent(groupId)}`,
        validation.data,
        sdk876OrgGroupSchema,
        requestOptions
      )
    },

    /**
     * Deletes a group. Requires `members:manage`.
     *
     * @see DELETE /organizations/{org_id}/groups/{group_id}
     */
    delete(
      orgId: string,
      groupId: string,
      requestOptions?: RequestOptions
    ): Promise<Result<DeletedOrgGroup>> {
      return sendAuthRequest(
        runtime,
        'DELETE',
        `/organizations/${encodeURIComponent(orgId)}/groups/${encodeURIComponent(groupId)}`,
        undefined,
        sdk876DeletedOrgGroupSchema,
        requestOptions
      )
    },

    /** Group membership — who gets the group's app access. */
    members,
    /** Group app assignments — which apps the group confers. */
    apps,
  }

  return { groups }
}
