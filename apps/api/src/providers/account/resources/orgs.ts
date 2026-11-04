import { sendAuthRequest } from '@876/projects/shared/account/request'
import type { SdkRuntime } from '@876/projects/shared/account/request'
import type { RequestOptions, Result } from '@876/projects/shared/account/types/api'
import {
  sdk876DeletedEmployeeProfileSchema,
  sdk876EmployeeNumberPolicySchema,
  sdk876EmployeeNumberPolicyUpdateParamsSchema,
  sdk876OrganizationSchema,
  sdk876OrganizationSelfUpdateParamsSchema,
  sdk876DeletedOrgContactSchema,
  sdk876DeletedOrgDepartmentSchema,
  sdk876DeletedOrgLocationSchema,
  sdk876OrgContactCreateParamsSchema,
  sdk876OrgContactListSchema,
  sdk876OrgContactSchema,
  sdk876OrgContactUpdateParamsSchema,
  sdk876EmployeeProfileCreateParamsSchema,
  sdk876EmployeeProfileListSchema,
  sdk876EmployeeProfileRetrieveParamsSchema,
  sdk876EmployeeProfileSchema,
  sdk876EmployeeProfileUpdateParamsSchema,
  sdk876OrgDepartmentCreateParamsSchema,
  sdk876OrgDepartmentListQuerySchema,
  sdk876OrgDepartmentListSchema,
  sdk876OrgDepartmentSchema,
  sdk876OrgDepartmentUpdateParamsSchema,
  sdk876DeletedOrgPositionSchema,
  sdk876OrgPositionCreateParamsSchema,
  sdk876OrgPositionListQuerySchema,
  sdk876OrgPositionListSchema,
  sdk876OrgPositionSchema,
  sdk876OrgPositionUpdateParamsSchema,
  sdk876OrgLocationCreateParamsSchema,
  sdk876OrgLocationListSchema,
  sdk876OrgLocationSchema,
  sdk876OrgLocationUpdateParamsSchema,
  sdk876AppAssignmentCreateParamsSchema,
  sdk876AppAssignmentListSchema,
  sdk876AppAssignmentSchema,
  sdk876DeletedOrgRoleSchema,
  sdk876OrgMemberListSchema,
  sdk876OrgMemberMeSchema,
  sdk876OrgMemberRoleUpdateParamsSchema,
  sdk876OrgMemberSchema,
  sdk876DeletedOrgMemberSchema,
  sdk876OrgRoleCreateParamsSchema,
  sdk876OrgRoleListSchema,
  sdk876OrgRoleSchema,
  sdk876OrgRoleUpdateParamsSchema,
  sdk876PermissionCatalogSchema,
  sdk876InviteTokenCreateParamsSchema,
  sdk876InviteTokenListSchema,
  sdk876InviteTokenSchema,
  sdk876SubscriptionListSchema,
  sdk876SubscriptionSchema,
} from '@876/projects/shared/account/types/orgs'
import type {
  DeletedEmployeeProfile,
  EmployeeNumberPolicy,
  EmployeeNumberPolicyUpdateParams,
  Organization,
  OrganizationSelfUpdateParams,
  DeletedOrgContact,
  DeletedOrgDepartment,
  DeletedOrgLocation,
  OrgContact,
  OrgContactCreateParams,
  OrgContactList,
  OrgContactUpdateParams,
  EmployeeProfile,
  EmployeeProfileCreateParams,
  EmployeeProfileList,
  EmployeeProfileRetrieveParams,
  EmployeeProfileUpdateParams,
  OrgDepartment,
  OrgDepartmentCreateParams,
  OrgDepartmentList,
  OrgDepartmentListQuery,
  OrgDepartmentUpdateParams,
  DeletedOrgPosition,
  OrgPosition,
  OrgPositionCreateParams,
  OrgPositionList,
  OrgPositionListQuery,
  OrgPositionUpdateParams,
  OrgLocation,
  OrgLocationCreateParams,
  OrgLocationList,
  OrgLocationUpdateParams,
  AppAssignment,
  AppAssignmentCreateParams,
  AppAssignmentList,
  DeletedOrgRole,
  OrgMember,
  DeletedOrgMember,
  OrgMemberList,
  OrgMemberMe,
  OrgMemberRoleUpdateParams,
  OrgRole,
  OrgRoleCreateParams,
  OrgRoleList,
  OrgRoleUpdateParams,
  PermissionCatalog,
  InviteToken,
  InviteTokenCreateParams,
  InviteTokenList,
  Subscription,
  SubscriptionList,
} from '@876/projects/shared/account/types/orgs'
import { validateParams } from '@876/projects/shared/account/validation'

/**
 * Self-scoped organization resources composed as `$876.organizations.*`,
 * `$876.locations.*`, `$876.contacts.*`, and other resource-first roots.
 *
 * Every method targets the caller's OWN organization: the backing session-tier
 * endpoints require an active membership in `orgId` (mutations require the
 * owner/admin role). Platform-wide administration lives in `@876/admin`.
 */
export function createOrgsResource(runtime: SdkRuntime) {
  return {
    /**
     * Retrieves the caller's organization record (business identity, contact,
     * address, locale).
     *
     * @see GET /organizations/{org_id}/details
     */
    retrieve(
      orgId: string,
      requestOptions?: RequestOptions
    ): Promise<Result<Organization>> {
      return sendAuthRequest(
        runtime,
        'GET',
        `/organizations/${orgId}/details`,
        undefined,
        sdk876OrganizationSchema,
        requestOptions
      )
    },

    /**
     * Updates the caller's organization profile. Platform-controlled fields
     * (slug, status) are not updatable here.
     *
     * @see PATCH /organizations/{org_id}/details
     */
    update(
      orgId: string,
      params: OrganizationSelfUpdateParams,
      requestOptions?: RequestOptions
    ): Promise<Result<Organization>> {
      const validation = validateParams(
        sdk876OrganizationSelfUpdateParamsSchema,
        params
      )
      if (validation.error) return Promise.resolve(validation)
      return sendAuthRequest(
        runtime,
        'PATCH',
        `/organizations/${orgId}/details`,
        validation.data,
        sdk876OrganizationSchema,
        requestOptions
      )
    },

    /** An organization's sites — HQ, branches, offices, warehouses. */
    locations: {
      /**
       * Creates a location in the caller's organization.
       *
       * @see POST /organizations/{org_id}/locations
       */
      create(
        orgId: string,
        params: OrgLocationCreateParams,
        requestOptions?: RequestOptions
      ): Promise<Result<OrgLocation>> {
        const validation = validateParams(
          sdk876OrgLocationCreateParamsSchema,
          params
        )
        if (validation.error) return Promise.resolve(validation)
        return sendAuthRequest(
          runtime,
          'POST',
          `/organizations/${orgId}/locations`,
          validation.data,
          sdk876OrgLocationSchema,
          requestOptions
        )
      },

      /**
       * Returns the caller's organization's locations.
       *
       * @see GET /organizations/{org_id}/locations
       */
      list(
        orgId: string,
        requestOptions?: RequestOptions
      ): Promise<Result<OrgLocationList>> {
        return sendAuthRequest(
          runtime,
          'GET',
          `/organizations/${orgId}/locations`,
          undefined,
          sdk876OrgLocationListSchema,
          requestOptions
        )
      },

      /**
       * Retrieves a location by ID.
       *
       * @see GET /organizations/{org_id}/locations/{location_id}
       */
      retrieve(
        orgId: string,
        locationId: string,
        requestOptions?: RequestOptions
      ): Promise<Result<OrgLocation>> {
        return sendAuthRequest(
          runtime,
          'GET',
          `/organizations/${orgId}/locations/${locationId}`,
          undefined,
          sdk876OrgLocationSchema,
          requestOptions
        )
      },

      /**
       * Updates a location.
       *
       * @see PATCH /organizations/{org_id}/locations/{location_id}
       */
      update(
        orgId: string,
        locationId: string,
        params: OrgLocationUpdateParams,
        requestOptions?: RequestOptions
      ): Promise<Result<OrgLocation>> {
        const validation = validateParams(
          sdk876OrgLocationUpdateParamsSchema,
          params
        )
        if (validation.error) return Promise.resolve(validation)
        return sendAuthRequest(
          runtime,
          'PATCH',
          `/organizations/${orgId}/locations/${locationId}`,
          validation.data,
          sdk876OrgLocationSchema,
          requestOptions
        )
      },

      /**
       * Soft-deletes a location.
       *
       * @see DELETE /organizations/{org_id}/locations/{location_id}
       */
      delete(
        orgId: string,
        locationId: string,
        requestOptions?: RequestOptions
      ): Promise<Result<DeletedOrgLocation>> {
        return sendAuthRequest(
          runtime,
          'DELETE',
          `/organizations/${orgId}/locations/${locationId}`,
          undefined,
          sdk876DeletedOrgLocationSchema,
          requestOptions
        )
      },
    },

    /**
     * An organization's contact people. Contacts may be linked to a platform
     * member (`user_id`, must be an active org member) or stand alone as
     * external (non-member) contacts.
     */
    contacts: {
      /**
       * Creates a contact in the caller's organization.
       *
       * @see POST /organizations/{org_id}/contacts
       */
      create(
        orgId: string,
        params: OrgContactCreateParams,
        requestOptions?: RequestOptions
      ): Promise<Result<OrgContact>> {
        const validation = validateParams(
          sdk876OrgContactCreateParamsSchema,
          params
        )
        if (validation.error) return Promise.resolve(validation)
        return sendAuthRequest(
          runtime,
          'POST',
          `/organizations/${orgId}/contacts`,
          validation.data,
          sdk876OrgContactSchema,
          requestOptions
        )
      },

      /**
       * Returns the caller's organization's contacts (primary first).
       *
       * @see GET /organizations/{org_id}/contacts
       */
      list(
        orgId: string,
        requestOptions?: RequestOptions
      ): Promise<Result<OrgContactList>> {
        return sendAuthRequest(
          runtime,
          'GET',
          `/organizations/${orgId}/contacts`,
          undefined,
          sdk876OrgContactListSchema,
          requestOptions
        )
      },

      /**
       * Retrieves a contact by ID.
       *
       * @see GET /organizations/{org_id}/contacts/{contact_id}
       */
      retrieve(
        orgId: string,
        contactId: string,
        requestOptions?: RequestOptions
      ): Promise<Result<OrgContact>> {
        return sendAuthRequest(
          runtime,
          'GET',
          `/organizations/${orgId}/contacts/${contactId}`,
          undefined,
          sdk876OrgContactSchema,
          requestOptions
        )
      },

      /**
       * Updates a contact.
       *
       * @see PATCH /organizations/{org_id}/contacts/{contact_id}
       */
      update(
        orgId: string,
        contactId: string,
        params: OrgContactUpdateParams,
        requestOptions?: RequestOptions
      ): Promise<Result<OrgContact>> {
        const validation = validateParams(
          sdk876OrgContactUpdateParamsSchema,
          params
        )
        if (validation.error) return Promise.resolve(validation)
        return sendAuthRequest(
          runtime,
          'PATCH',
          `/organizations/${orgId}/contacts/${contactId}`,
          validation.data,
          sdk876OrgContactSchema,
          requestOptions
        )
      },

      /**
       * Soft-deletes a contact.
       *
       * @see DELETE /organizations/{org_id}/contacts/{contact_id}
       */
      delete(
        orgId: string,
        contactId: string,
        requestOptions?: RequestOptions
      ): Promise<Result<DeletedOrgContact>> {
        return sendAuthRequest(
          runtime,
          'DELETE',
          `/organizations/${orgId}/contacts/${contactId}`,
          undefined,
          sdk876DeletedOrgContactSchema,
          requestOptions
        )
      },
    },

    /** An organization's departments (nested via `parent_department_id`). */
    departments: {
      /**
       * Creates a department in the caller's organization.
       *
       * @see POST /organizations/{org_id}/departments
       */
      create(
        orgId: string,
        params: OrgDepartmentCreateParams,
        requestOptions?: RequestOptions
      ): Promise<Result<OrgDepartment>> {
        const validation = validateParams(
          sdk876OrgDepartmentCreateParamsSchema,
          params
        )
        if (validation.error) return Promise.resolve(validation)
        return sendAuthRequest(
          runtime,
          'POST',
          `/organizations/${orgId}/departments`,
          validation.data,
          sdk876OrgDepartmentSchema,
          requestOptions
        )
      },

      /**
       * Returns the caller's organization's departments.
       *
       * @see GET /organizations/{org_id}/departments
       */
      list(
        orgId: string,
        query?: OrgDepartmentListQuery,
        requestOptions?: RequestOptions
      ): Promise<Result<OrgDepartmentList>> {
        const validation = validateParams(
          sdk876OrgDepartmentListQuerySchema,
          query ?? {}
        )
        if (validation.error) return Promise.resolve(validation)
        const search = new URLSearchParams()
        if (validation.data.kind) search.set('kind', validation.data.kind)
        if (validation.data.status) search.set('status', validation.data.status)
        const suffix = search.size > 0 ? `?${search.toString()}` : ''
        return sendAuthRequest(
          runtime,
          'GET',
          `/organizations/${orgId}/departments${suffix}`,
          undefined,
          sdk876OrgDepartmentListSchema,
          requestOptions
        )
      },

      /**
       * Retrieves a department by ID.
       *
       * @see GET /organizations/{org_id}/departments/{department_id}
       */
      retrieve(
        orgId: string,
        departmentId: string,
        requestOptions?: RequestOptions
      ): Promise<Result<OrgDepartment>> {
        return sendAuthRequest(
          runtime,
          'GET',
          `/organizations/${orgId}/departments/${departmentId}`,
          undefined,
          sdk876OrgDepartmentSchema,
          requestOptions
        )
      },

      /**
       * Updates a department.
       *
       * @see PATCH /organizations/{org_id}/departments/{department_id}
       */
      update(
        orgId: string,
        departmentId: string,
        params: OrgDepartmentUpdateParams,
        requestOptions?: RequestOptions
      ): Promise<Result<OrgDepartment>> {
        const validation = validateParams(
          sdk876OrgDepartmentUpdateParamsSchema,
          params
        )
        if (validation.error) return Promise.resolve(validation)
        return sendAuthRequest(
          runtime,
          'PATCH',
          `/organizations/${orgId}/departments/${departmentId}`,
          validation.data,
          sdk876OrgDepartmentSchema,
          requestOptions
        )
      },

      /**
       * Soft-deletes a department.
       *
       * @see DELETE /organizations/{org_id}/departments/{department_id}
       */
      delete(
        orgId: string,
        departmentId: string,
        requestOptions?: RequestOptions
      ): Promise<Result<DeletedOrgDepartment>> {
        return sendAuthRequest(
          runtime,
          'DELETE',
          `/organizations/${orgId}/departments/${departmentId}`,
          undefined,
          sdk876DeletedOrgDepartmentSchema,
          requestOptions
        )
      },
    },

    /** An organization's positions (designation catalog). */
    positions: {
      /**
       * Creates a position in the caller's organization.
       *
       * @see POST /organizations/{org_id}/positions
       */
      create(
        orgId: string,
        params: OrgPositionCreateParams,
        requestOptions?: RequestOptions
      ): Promise<Result<OrgPosition>> {
        const validation = validateParams(
          sdk876OrgPositionCreateParamsSchema,
          params
        )
        if (validation.error) return Promise.resolve(validation)
        return sendAuthRequest(
          runtime,
          'POST',
          `/organizations/${orgId}/positions`,
          validation.data,
          sdk876OrgPositionSchema,
          requestOptions
        )
      },

      /**
       * Returns the caller's organization's positions.
       *
       * @see GET /organizations/{org_id}/positions
       */
      list(
        orgId: string,
        query?: OrgPositionListQuery,
        requestOptions?: RequestOptions
      ): Promise<Result<OrgPositionList>> {
        const validation = validateParams(
          sdk876OrgPositionListQuerySchema,
          query ?? {}
        )
        if (validation.error) return Promise.resolve(validation)
        const search = new URLSearchParams()
        if (validation.data.status) search.set('status', validation.data.status)
        const suffix = search.size > 0 ? `?${search.toString()}` : ''
        return sendAuthRequest(
          runtime,
          'GET',
          `/organizations/${orgId}/positions${suffix}`,
          undefined,
          sdk876OrgPositionListSchema,
          requestOptions
        )
      },

      /**
       * Retrieves a position by ID.
       *
       * @see GET /organizations/{org_id}/positions/{position_id}
       */
      retrieve(
        orgId: string,
        positionId: string,
        requestOptions?: RequestOptions
      ): Promise<Result<OrgPosition>> {
        return sendAuthRequest(
          runtime,
          'GET',
          `/organizations/${orgId}/positions/${positionId}`,
          undefined,
          sdk876OrgPositionSchema,
          requestOptions
        )
      },

      /**
       * Updates a position.
       *
       * @see PATCH /organizations/{org_id}/positions/{position_id}
       */
      update(
        orgId: string,
        positionId: string,
        params: OrgPositionUpdateParams,
        requestOptions?: RequestOptions
      ): Promise<Result<OrgPosition>> {
        const validation = validateParams(
          sdk876OrgPositionUpdateParamsSchema,
          params
        )
        if (validation.error) return Promise.resolve(validation)
        return sendAuthRequest(
          runtime,
          'PATCH',
          `/organizations/${orgId}/positions/${positionId}`,
          validation.data,
          sdk876OrgPositionSchema,
          requestOptions
        )
      },

      /**
       * Deletes a position.
       *
       * @see DELETE /organizations/{org_id}/positions/{position_id}
       */
      delete(
        orgId: string,
        positionId: string,
        requestOptions?: RequestOptions
      ): Promise<Result<DeletedOrgPosition>> {
        return sendAuthRequest(
          runtime,
          'DELETE',
          `/organizations/${orgId}/positions/${positionId}`,
          undefined,
          sdk876DeletedOrgPositionSchema,
          requestOptions
        )
      },

      /**
       * Lists the employee profiles holding a position.
       *
       * @see GET /organizations/{org_id}/positions/{position_id}/members
       */
      members(
        orgId: string,
        positionId: string,
        requestOptions?: RequestOptions
      ): Promise<Result<EmployeeProfileList>> {
        return sendAuthRequest(
          runtime,
          'GET',
          `/organizations/${orgId}/positions/${positionId}/members`,
          undefined,
          sdk876EmployeeProfileListSchema,
          requestOptions
        )
      },
    },

    /**
     * Employment records (1:1 with memberships): job title, department,
     * location, manager, and SCIM enterprise fields.
     */
    employees: {
      /**
       * Creates the employee profile for a membership in the caller's org.
       *
       * @see POST /organizations/{org_id}/employees
       */
      create(
        orgId: string,
        params: EmployeeProfileCreateParams,
        requestOptions?: RequestOptions
      ): Promise<Result<EmployeeProfile>> {
        const validation = validateParams(
          sdk876EmployeeProfileCreateParamsSchema,
          params
        )
        if (validation.error) return Promise.resolve(validation)
        return sendAuthRequest(
          runtime,
          'POST',
          `/organizations/${orgId}/employees`,
          validation.data,
          sdk876EmployeeProfileSchema,
          requestOptions
        )
      },

      /**
       * Returns the caller's organization's employee profiles.
       *
       * @see GET /organizations/{org_id}/employees
       */
      list(
        orgId: string,
        requestOptions?: RequestOptions
      ): Promise<Result<EmployeeProfileList>> {
        return sendAuthRequest(
          runtime,
          'GET',
          `/organizations/${orgId}/employees`,
          undefined,
          sdk876EmployeeProfileListSchema,
          requestOptions
        )
      },

      /**
       * Retrieves an employee profile by ID or membership (typed lookup).
       *
       * retrieve(orgId, profileId) keeps the existing id form.
       * retrieve(orgId, { id }) is the typed id form.
       * retrieve(orgId, { membershipId }) reads the member work profile.
       *
       * @see GET /organizations/{org_id}/employees/{profile_id}
       * @see GET /organizations/{org_id}/members/{membership_id}/work-profile
       */
      retrieve(
        orgId: string,
        profileIdOrLookup: string | EmployeeProfileRetrieveParams,
        requestOptions?: RequestOptions
      ): Promise<Result<EmployeeProfile>> {
        if (typeof profileIdOrLookup === 'string') {
          return sendAuthRequest(
            runtime,
            'GET',
            `/organizations/${orgId}/employees/${profileIdOrLookup}`,
            undefined,
            sdk876EmployeeProfileSchema,
            requestOptions
          )
        }
        const validation = validateParams(
          sdk876EmployeeProfileRetrieveParamsSchema,
          profileIdOrLookup
        )
        if (validation.error) return Promise.resolve(validation)
        if ('membershipId' in validation.data) {
          return sendAuthRequest(
            runtime,
            'GET',
            `/organizations/${encodeURIComponent(orgId)}/members/${encodeURIComponent(validation.data.membershipId)}/work-profile`,
            undefined,
            sdk876EmployeeProfileSchema,
            requestOptions
          )
        }
        return sendAuthRequest(
          runtime,
          'GET',
          `/organizations/${orgId}/employees/${validation.data.id}`,
          undefined,
          sdk876EmployeeProfileSchema,
          requestOptions
        )
      },

      /**
       * Updates an employee profile.
       *
       * @see PATCH /organizations/{org_id}/employees/{profile_id}
       */
      update(
        orgId: string,
        profileId: string,
        params: EmployeeProfileUpdateParams,
        requestOptions?: RequestOptions
      ): Promise<Result<EmployeeProfile>> {
        const validation = validateParams(
          sdk876EmployeeProfileUpdateParamsSchema,
          params
        )
        if (validation.error) return Promise.resolve(validation)
        return sendAuthRequest(
          runtime,
          'PATCH',
          `/organizations/${orgId}/employees/${profileId}`,
          validation.data,
          sdk876EmployeeProfileSchema,
          requestOptions
        )
      },

      /**
       * Soft-deletes an employee profile.
       *
       * @see DELETE /organizations/{org_id}/employees/{profile_id}
       */
      delete(
        orgId: string,
        profileId: string,
        requestOptions?: RequestOptions
      ): Promise<Result<DeletedEmployeeProfile>> {
        return sendAuthRequest(
          runtime,
          'DELETE',
          `/organizations/${orgId}/employees/${profileId}`,
          undefined,
          sdk876DeletedEmployeeProfileSchema,
          requestOptions
        )
      },
    },

    /**
     * Optional per-org employee-number policy that controls auto-assigned
     * numbers. Reads require membership; writes require `structure:manage`.
     */
    employeeNumberPolicy: {
      /**
       * Retrieves the stored policy or the catalog default when nothing is
       * stored. The default is not persisted.
       *
       * @see GET /organizations/{org_id}/employee-number-policy
       */
      retrieve(
        orgId: string,
        requestOptions?: RequestOptions
      ): Promise<Result<EmployeeNumberPolicy>> {
        return sendAuthRequest(
          runtime,
          'GET',
          `/organizations/${orgId}/employee-number-policy`,
          undefined,
          sdk876EmployeeNumberPolicySchema,
          requestOptions
        )
      },

      /**
       * Upserts the employee-number policy.
       *
       * @see PATCH /organizations/{org_id}/employee-number-policy
       */
      update(
        orgId: string,
        params: EmployeeNumberPolicyUpdateParams,
        requestOptions?: RequestOptions
      ): Promise<Result<EmployeeNumberPolicy>> {
        const validation = validateParams(
          sdk876EmployeeNumberPolicyUpdateParamsSchema,
          params
        )
        if (validation.error) return Promise.resolve(validation)
        return sendAuthRequest(
          runtime,
          'PATCH',
          `/organizations/${orgId}/employee-number-policy`,
          validation.data,
          sdk876EmployeeNumberPolicySchema,
          requestOptions
        )
      },
    },

    /**
     * The org-level permission catalog — the valid permission strings custom
     * roles may grant, grouped for display.
     */
    permissions: {
      /**
       * Retrieves the grouped org permission catalog.
       *
       * @see GET /organizations/permissions/catalog
       */
      retrieve(
        requestOptions?: RequestOptions
      ): Promise<Result<PermissionCatalog>> {
        return sendAuthRequest(
          runtime,
          'GET',
          '/organizations/permissions/catalog',
          undefined,
          sdk876PermissionCatalogSchema,
          requestOptions
        )
      },
    },

    /**
     * Org roles: default system roles (super-admin, admin, staff)
     * seeded at org creation, plus the org's custom roles. Reads require
     * membership; mutations require `roles:manage`. System roles are immutable.
     */
    roles: {
      /**
       * Creates a custom role in the caller's organization.
       *
       * @see POST /organizations/{org_id}/roles
       */
      create(
        orgId: string,
        params: OrgRoleCreateParams,
        requestOptions?: RequestOptions
      ): Promise<Result<OrgRole>> {
        const validation = validateParams(
          sdk876OrgRoleCreateParamsSchema,
          params
        )
        if (validation.error) return Promise.resolve(validation)
        return sendAuthRequest(
          runtime,
          'POST',
          `/organizations/${orgId}/roles`,
          validation.data,
          sdk876OrgRoleSchema,
          requestOptions
        )
      },

      /**
       * Returns the organization's roles (system roles first).
       *
       * @see GET /organizations/{org_id}/roles
       */
      list(
        orgId: string,
        requestOptions?: RequestOptions
      ): Promise<Result<OrgRoleList>> {
        return sendAuthRequest(
          runtime,
          'GET',
          `/organizations/${orgId}/roles`,
          undefined,
          sdk876OrgRoleListSchema,
          requestOptions
        )
      },

      /**
       * Retrieves a role by ID.
       *
       * @see GET /organizations/{org_id}/roles/{role_id}
       */
      retrieve(
        orgId: string,
        roleId: string,
        requestOptions?: RequestOptions
      ): Promise<Result<OrgRole>> {
        return sendAuthRequest(
          runtime,
          'GET',
          `/organizations/${orgId}/roles/${roleId}`,
          undefined,
          sdk876OrgRoleSchema,
          requestOptions
        )
      },

      /**
       * Updates a custom role (system roles are immutable).
       *
       * @see PATCH /organizations/{org_id}/roles/{role_id}
       */
      update(
        orgId: string,
        roleId: string,
        params: OrgRoleUpdateParams,
        requestOptions?: RequestOptions
      ): Promise<Result<OrgRole>> {
        const validation = validateParams(
          sdk876OrgRoleUpdateParamsSchema,
          params
        )
        if (validation.error) return Promise.resolve(validation)
        return sendAuthRequest(
          runtime,
          'PATCH',
          `/organizations/${orgId}/roles/${roleId}`,
          validation.data,
          sdk876OrgRoleSchema,
          requestOptions
        )
      },

      /**
       * Deletes an unused custom role.
       *
       * @see DELETE /organizations/{org_id}/roles/{role_id}
       */
      delete(
        orgId: string,
        roleId: string,
        requestOptions?: RequestOptions
      ): Promise<Result<DeletedOrgRole>> {
        return sendAuthRequest(
          runtime,
          'DELETE',
          `/organizations/${orgId}/roles/${roleId}`,
          undefined,
          sdk876DeletedOrgRoleSchema,
          requestOptions
        )
      },
    },

    /**
     * The organization's member directory (memberships joined with user
     * identity fields). Listing requires `members:read`; role changes require
     * `members:manage` (super-admin transitions are super-admin-only).
     */
    members: {
      /**
       * Returns the organization's members.
       *
       * @see GET /organizations/{org_id}/members
       */
      list(
        orgId: string,
        requestOptions?: RequestOptions
      ): Promise<Result<OrgMemberList>> {
        return sendAuthRequest(
          runtime,
          'GET',
          `/organizations/${orgId}/members`,
          undefined,
          sdk876OrgMemberListSchema,
          requestOptions
        )
      },

      /**
       * Retrieves the caller's own membership with effective permissions —
       * the Enterprise app's permission bootstrap.
       *
       * @see GET /organizations/{org_id}/members/me
       */
      retrieveMe(
        orgId: string,
        requestOptions?: RequestOptions
      ): Promise<Result<OrgMemberMe>> {
        return sendAuthRequest(
          runtime,
          'GET',
          `/organizations/${orgId}/members/me`,
          undefined,
          sdk876OrgMemberMeSchema,
          requestOptions
        )
      },

      /**
       * Changes a member's org role (by role name, system or custom).
       *
       * @see PATCH /organizations/{org_id}/members/{membership_id}
       */
      update(
        orgId: string,
        membershipId: string,
        params: OrgMemberRoleUpdateParams,
        requestOptions?: RequestOptions
      ): Promise<Result<OrgMember>> {
        const validation = validateParams(
          sdk876OrgMemberRoleUpdateParamsSchema,
          params
        )
        if (validation.error) return Promise.resolve(validation)
        return sendAuthRequest(
          runtime,
          'PATCH',
          `/organizations/${orgId}/members/${membershipId}`,
          validation.data,
          sdk876OrgMemberSchema,
          requestOptions
        )
      },

      delete(
        orgId: string,
        membershipId: string,
        requestOptions?: RequestOptions
      ): Promise<Result<DeletedOrgMember>> {
        return sendAuthRequest(
          runtime,
          'DELETE',
          `/organizations/${orgId}/members/${membershipId}`,
          undefined,
          sdk876DeletedOrgMemberSchema,
          requestOptions
        )
      },
    },

    invites: {
      list(
        orgId: string,
        requestOptions?: RequestOptions
      ): Promise<Result<InviteTokenList>> {
        return sendAuthRequest(
          runtime,
          'GET',
          `/organizations/${orgId}/invites`,
          undefined,
          sdk876InviteTokenListSchema,
          requestOptions
        )
      },

      create(
        orgId: string,
        params: InviteTokenCreateParams,
        requestOptions?: RequestOptions
      ): Promise<Result<InviteToken>> {
        const validation = validateParams(
          sdk876InviteTokenCreateParamsSchema,
          params
        )
        if (validation.error) return Promise.resolve(validation)
        return sendAuthRequest(
          runtime,
          'POST',
          `/organizations/${orgId}/invites`,
          validation.data,
          sdk876InviteTokenSchema,
          requestOptions
        )
      },

      revoke(
        orgId: string,
        inviteId: string,
        requestOptions?: RequestOptions
      ): Promise<Result<InviteToken>> {
        return sendAuthRequest(
          runtime,
          'DELETE',
          `/organizations/${orgId}/invites/${inviteId}`,
          undefined,
          sdk876InviteTokenSchema,
          requestOptions
        )
      },
    },

    subscriptions: {
      list(
        orgId: string,
        requestOptions?: RequestOptions
      ): Promise<Result<SubscriptionList>> {
        return sendAuthRequest(
          runtime,
          'GET',
          `/organizations/${orgId}/subscriptions`,
          undefined,
          sdk876SubscriptionListSchema,
          requestOptions
        )
      },

      retrieve(
        params:
          | { organizationId: string; appId: string }
          | { organizationId: string; appSlug: string },
        requestOptions?: RequestOptions
      ): Promise<Result<Subscription>> {
        if ('appSlug' in params) {
          return sendAuthRequest(
            runtime,
            'GET',
            `/organizations/${params.organizationId}/subscriptions/by-slug/${params.appSlug}`,
            undefined,
            sdk876SubscriptionSchema,
            requestOptions
          )
        }
        return sendAuthRequest(
          runtime,
          'GET',
          `/organizations/${params.organizationId}/subscriptions/${params.appId}`,
          undefined,
          sdk876SubscriptionSchema,
          requestOptions
        )
      },
    },

    /**
     * Per-member app assignments (user→app grants inside the org). The org
     * must be provisioned for the app first. Reads require `apps:read`;
     * create/revoke require `apps:assign`.
     */
    appAssignments: {
      /**
       * Assigns a member to a provisioned app (re-activates a revoked grant).
       *
       * @see POST /organizations/{org_id}/app-assignments
       */
      create(
        orgId: string,
        params: AppAssignmentCreateParams,
        requestOptions?: RequestOptions
      ): Promise<Result<AppAssignment>> {
        const validation = validateParams(
          sdk876AppAssignmentCreateParamsSchema,
          params
        )
        if (validation.error) return Promise.resolve(validation)
        return sendAuthRequest(
          runtime,
          'POST',
          `/organizations/${orgId}/app-assignments`,
          validation.data,
          sdk876AppAssignmentSchema,
          requestOptions
        )
      },

      /**
       * Returns the organization's app assignments.
       *
       * @see GET /organizations/{org_id}/app-assignments
       */
      list(
        orgId: string,
        params?: {
          userId?: string | undefined
          appId?: string | undefined
          includeRevoked?: boolean | undefined
        },
        requestOptions?: RequestOptions
      ): Promise<Result<AppAssignmentList>> {
        const query = new URLSearchParams()
        if (params?.userId) query.set('user_id', params.userId)
        if (params?.appId) query.set('app_id', params.appId)
        if (params?.includeRevoked) query.set('include_revoked', 'true')
        const suffix = query.size > 0 ? `?${query.toString()}` : ''
        return sendAuthRequest(
          runtime,
          'GET',
          `/organizations/${orgId}/app-assignments${suffix}`,
          undefined,
          sdk876AppAssignmentListSchema,
          requestOptions
        )
      },

      /**
       * Revokes an app assignment (returns it with `status: "revoked"`).
       *
       * @see DELETE /organizations/{org_id}/app-assignments/{assignment_id}
       */
      revoke(
        orgId: string,
        assignmentId: string,
        requestOptions?: RequestOptions
      ): Promise<Result<AppAssignment>> {
        return sendAuthRequest(
          runtime,
          'DELETE',
          `/organizations/${orgId}/app-assignments/${assignmentId}`,
          undefined,
          sdk876AppAssignmentSchema,
          requestOptions
        )
      },
    },
  }
}
