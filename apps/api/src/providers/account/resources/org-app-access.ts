import { sendAuthRequest } from '@876/projects/shared/account/request'
import type { SdkRuntime } from '@876/projects/shared/account/request'
import type { RequestOptions, Result } from '@876/projects/shared/account/types/api'
import {
  sdk876AppAccessExplainSchema,
  type AppAccessExplain,
} from '@876/projects/shared/account/types/groups'
import {
  sdk876AppMembershipCreateParamsSchema,
  sdk876AppMembershipListSchema,
  sdk876AppMembershipSchema,
  sdk876AppMembershipUpdateParamsSchema,
  sdk876AppRoleListSchema,
  sdk876AppRoleSchema,
  sdk876AppRoleCreateParamsSchema,
  sdk876AppRoleUpdateParamsSchema,
  sdk876AppPermissionListSchema,
  sdk876DeletedAppRoleSchema,
  sdk876DeletedAppMembershipSchema,
  type AppMembership,
  type AppMembershipCreateParams,
  type AppMembershipList,
  type AppMembershipUpdateParams,
  type AppRoleList,
  type AppRole,
  type AppRoleCreateParams,
  type AppRoleUpdateParams,
  type AppPermissionList,
  type DeletedAppRole,
  type DeletedAppMembership,
} from '@876/projects/shared/account/types/app-memberships'
import { validateParams } from '@876/projects/shared/account/validation'

/**
 * Organization-scoped app access at signed-in session authority.
 *
 * These are the same routes Console reaches at operator authority. They are
 * declared `security: 'session'` in the identity API, which authorizes an
 * organization member for reads and requires `apps:assign` for writes — so a
 * product app's own settings surface can manage its members without an operator
 * credential. The API remains the authorization boundary; exposing the resource
 * here only makes the caller's authority visible.
 *
 * Self-scoped reads stay on the Account root as `$876.appMemberships.me`.
 */
export function createOrgAppAccessResources(runtime: SdkRuntime) {
  const orgAppPermissions = {
    /** Lists the permission catalog visible to a member for one app. */
    list(
      orgId: string,
      appId: string,
      requestOptions?: RequestOptions
    ): Promise<Result<AppPermissionList>> {
      return sendAuthRequest(
        runtime,
        'GET',
        `/organizations/${encodeURIComponent(orgId)}/apps/${encodeURIComponent(appId)}/permissions`,
        undefined,
        sdk876AppPermissionListSchema,
        requestOptions
      )
    },
  }

  const orgAppRoles = {
    /**
     * Lists the app roles assignable in this organization for one app.
     *
     * @see GET /organizations/{org_id}/apps/{app_id}/roles
     */
    list(
      orgId: string,
      appId: string,
      requestOptions?: RequestOptions
    ): Promise<Result<AppRoleList>> {
      return sendAuthRequest(
        runtime,
        'GET',
        `/organizations/${encodeURIComponent(orgId)}/apps/${encodeURIComponent(appId)}/roles`,
        undefined,
        sdk876AppRoleListSchema,
        requestOptions
      )
    },

    retrieve(
      orgId: string,
      appId: string,
      roleId: string,
      requestOptions?: RequestOptions
    ): Promise<Result<AppRole>> {
      return sendAuthRequest(
        runtime,
        'GET',
        `/organizations/${encodeURIComponent(orgId)}/apps/${encodeURIComponent(appId)}/roles/${encodeURIComponent(roleId)}`,
        undefined,
        sdk876AppRoleSchema,
        requestOptions
      )
    },

    create(
      orgId: string,
      appId: string,
      params: AppRoleCreateParams,
      requestOptions?: RequestOptions
    ): Promise<Result<AppRole>> {
      const validation = validateParams(sdk876AppRoleCreateParamsSchema, params)
      if (validation.error) return Promise.resolve(validation)

      return sendAuthRequest(
        runtime,
        'POST',
        `/organizations/${encodeURIComponent(orgId)}/apps/${encodeURIComponent(appId)}/roles`,
        validation.data,
        sdk876AppRoleSchema,
        requestOptions
      )
    },

    update(
      orgId: string,
      appId: string,
      roleId: string,
      params: AppRoleUpdateParams,
      requestOptions?: RequestOptions
    ): Promise<Result<AppRole>> {
      const validation = validateParams(sdk876AppRoleUpdateParamsSchema, params)
      if (validation.error) return Promise.resolve(validation)

      return sendAuthRequest(
        runtime,
        'PATCH',
        `/organizations/${encodeURIComponent(orgId)}/apps/${encodeURIComponent(appId)}/roles/${encodeURIComponent(roleId)}`,
        validation.data,
        sdk876AppRoleSchema,
        requestOptions
      )
    },

    delete(
      orgId: string,
      appId: string,
      roleId: string,
      requestOptions?: RequestOptions
    ): Promise<Result<DeletedAppRole>> {
      return sendAuthRequest(
        runtime,
        'DELETE',
        `/organizations/${encodeURIComponent(orgId)}/apps/${encodeURIComponent(appId)}/roles/${encodeURIComponent(roleId)}`,
        undefined,
        sdk876DeletedAppRoleSchema,
        requestOptions
      )
    },
  }

  const appMemberships = {
    /**
     * Lists app memberships across the organization.
     *
     * @see GET /organizations/{org_id}/app-memberships
     */
    list(
      orgId: string,
      params: {
        userId?: string
        appId?: string
        includeRevoked?: boolean
      } = {},
      requestOptions?: RequestOptions
    ): Promise<Result<AppMembershipList>> {
      const query = new URLSearchParams()
      if (params.userId) query.set('user_id', params.userId)
      if (params.appId) query.set('app_id', params.appId)
      if (params.includeRevoked) query.set('include_revoked', 'true')
      const suffix = query.size > 0 ? `?${query.toString()}` : ''

      return sendAuthRequest(
        runtime,
        'GET',
        `/organizations/${encodeURIComponent(orgId)}/app-memberships${suffix}`,
        undefined,
        sdk876AppMembershipListSchema,
        requestOptions
      )
    },

    /**
     * Returns one profile per entitled app for a single organization member.
     *
     * @see GET /organizations/{org_id}/members/{membership_id}/app-memberships
     */
    listForMember(
      orgId: string,
      membershipId: string,
      requestOptions?: RequestOptions
    ): Promise<Result<AppMembershipList>> {
      return sendAuthRequest(
        runtime,
        'GET',
        `/organizations/${encodeURIComponent(orgId)}/members/${encodeURIComponent(membershipId)}/app-memberships`,
        undefined,
        sdk876AppMembershipListSchema,
        requestOptions
      )
    },

    /**
     * Returns the roster of members with access to one app.
     *
     * @see GET /organizations/{org_id}/apps/{app_id}/members
     */
    listForApp(
      orgId: string,
      appId: string,
      requestOptions?: RequestOptions
    ): Promise<Result<AppMembershipList>> {
      return sendAuthRequest(
        runtime,
        'GET',
        `/organizations/${encodeURIComponent(orgId)}/apps/${encodeURIComponent(appId)}/members`,
        undefined,
        sdk876AppMembershipListSchema,
        requestOptions
      )
    },

    /**
     * Retrieves one app membership.
     *
     * @see GET /organizations/{org_id}/app-memberships/{assignment_id}
     */
    retrieve(
      orgId: string,
      assignmentId: string,
      requestOptions?: RequestOptions
    ): Promise<Result<AppMembership>> {
      return sendAuthRequest(
        runtime,
        'GET',
        `/organizations/${encodeURIComponent(orgId)}/app-memberships/${encodeURIComponent(assignmentId)}`,
        undefined,
        sdk876AppMembershipSchema,
        requestOptions
      )
    },

    /**
     * Assigns a member to an app. Requires `apps:assign`.
     *
     * @see POST /organizations/{org_id}/app-memberships
     */
    create(
      orgId: string,
      params: AppMembershipCreateParams,
      requestOptions?: RequestOptions
    ): Promise<Result<AppMembership>> {
      const validation = validateParams(
        sdk876AppMembershipCreateParamsSchema,
        params
      )
      if (validation.error) return Promise.resolve(validation)

      return sendAuthRequest(
        runtime,
        'POST',
        `/organizations/${encodeURIComponent(orgId)}/app-memberships`,
        validation.data,
        sdk876AppMembershipSchema,
        requestOptions
      )
    },

    /**
     * Changes a member's app role or permission overrides. Requires `apps:assign`.
     *
     * @see PATCH /organizations/{org_id}/app-memberships/{assignment_id}
     */
    update(
      orgId: string,
      assignmentId: string,
      params: AppMembershipUpdateParams,
      requestOptions?: RequestOptions
    ): Promise<Result<AppMembership>> {
      const validation = validateParams(
        sdk876AppMembershipUpdateParamsSchema,
        params
      )
      if (validation.error) return Promise.resolve(validation)

      return sendAuthRequest(
        runtime,
        'PATCH',
        `/organizations/${encodeURIComponent(orgId)}/app-memberships/${encodeURIComponent(assignmentId)}`,
        validation.data,
        sdk876AppMembershipSchema,
        requestOptions
      )
    },

    /**
     * Revokes a member's app access. Requires `apps:assign`.
     *
     * @see DELETE /organizations/{org_id}/app-memberships/{assignment_id}
     */
    delete(
      orgId: string,
      assignmentId: string,
      requestOptions?: RequestOptions
    ): Promise<Result<DeletedAppMembership>> {
      return sendAuthRequest(
        runtime,
        'DELETE',
        `/organizations/${encodeURIComponent(orgId)}/app-memberships/${encodeURIComponent(assignmentId)}`,
        undefined,
        sdk876DeletedAppMembershipSchema,
        requestOptions
      )
    },
  }

  const appAccess = {
    /**
     * Explains one member's effective app permissions, listing the direct
     * assignment and every active group assignment that contributes.
     *
     * @see GET /organizations/{org_id}/members/{membership_id}/apps/{app_id}/access
     */
    explain(
      orgId: string,
      membershipId: string,
      appId: string,
      requestOptions?: RequestOptions
    ): Promise<Result<AppAccessExplain>> {
      return sendAuthRequest(
        runtime,
        'GET',
        `/organizations/${encodeURIComponent(orgId)}/members/${encodeURIComponent(membershipId)}/apps/${encodeURIComponent(appId)}/access`,
        undefined,
        sdk876AppAccessExplainSchema,
        requestOptions
      )
    },
  }

  return { orgAppRoles, orgAppPermissions, appMemberships, appAccess }
}
