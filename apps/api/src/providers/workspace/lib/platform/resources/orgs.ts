import { toCursorQuery, type CursorPageParams } from '@876/projects/shared/core/client/index'

import { adminRequest } from '../request.js'
import type { AdminRuntime } from '../runtime.js'
import type {
  AdminAppAssignment,
  AdminAppAssignmentCreateParams,
  AdminDeletedEmployeeProfile,
  AdminDeletedOrgContact,
  AdminDeletedOrgRole,
  AdminDeletedOrgDepartment,
  AdminDeletedOrganization,
  AdminDeletedOrgLocation,
  AdminEmployeeProfile,
  AdminEmployeeProfileCreateParams,
  AdminEmployeeProfileUpdateParams,
  AdminWorkProfileProjectionParams,
  AdminInviteCreateParams,
  AdminInviteToken,
  AdminIdentityLinkParams,
  AdminIdentityInviteParams,
  AdminIdentitySuspendParams,
  AdminListResponse,
  AdminMembership,
  AdminOrganization,
  AdminOrganizationCreateParams,
  AdminOrganizationUpdateParams,
  AdminOrgContact,
  AdminOrgContactCreateParams,
  AdminOrgContactUpdateParams,
  AdminOrgDepartment,
  AdminOrgDepartmentCreateParams,
  AdminOrgDepartmentUpdateParams,
  AdminOrgPosition,
  AdminOrgPositionCreateParams,
  AdminOrgPositionUpdateParams,
  AdminDeletedOrgPosition,
  AdminOrgLocation,
  AdminOrgLocationCreateParams,
  AdminOrgLocationUpdateParams,
  AdminOrgMember,
  AdminDeletedOrgMember,
  AdminOrgRole,
  AdminOrgRoleCreateParams,
  AdminOrgRoleUpdateParams,
  AdminOrgSetupParams,
  AdminPermissionCatalog,
  AdminResult,
  AdminSearchResponse,
  AdminSubscription,
  AdminSubscriptionBatch,
  AdminSubscriptionStatus,
} from '../types.js'

/** Organization administration resources composed onto resource-first roots. */
export function createAdminOrgsResource(runtime: AdminRuntime) {
  return {
    /**
     * Creates an organization object.
     *
     * @param params - The parameters to create the organization with.
     * @returns A result containing the created organization, or an error.
     */
    create(params: AdminOrganizationCreateParams) {
      return adminRequest<AdminOrganization>(runtime, {
        method: 'POST',
        path: '/organizations',
        body: params,
      })
    },

    /**
     * Returns a list of organizations.
     *
     * @param params - Optional pagination and filtering parameters.
     * @returns A result containing a list object of organizations, or an error.
     */
    list(
      params?: CursorPageParams & {
        search?: string
        includeDeleted?: boolean
        /** Filter to organizations with this exact status (e.g. `active`, `suspended`, `archived`). */
        status?: string
      }
    ) {
      return adminRequest<AdminListResponse<AdminOrganization>>(runtime, {
        method: 'GET',
        path: '/organizations',
        query: {
          ...toCursorQuery(params),
          search: params?.search,
          include_deleted: params?.includeDeleted,
          status: params?.status,
        },
      })
    },

    /**
     * Retrieves an organization by ID or slug (typed lookup object).
     *
     * retrieve({ id }) or retrieve({ slug })
     */
    retrieve(
      params:
        | { id: string; slug?: never; includeDeleted?: boolean }
        | { slug: string; id?: never; includeDeleted?: boolean }
    ) {
      if ('slug' in params) {
        return adminRequest<AdminOrganization>(runtime, {
          method: 'GET',
          path: `/organizations/by-slug/${params.slug}`,
          query: {
            include_deleted: params.includeDeleted,
          },
        })
      }
      return adminRequest<AdminOrganization>(runtime, {
        method: 'GET',
        path: `/organizations/${params.id}`,
        query: {
          include_deleted: params.includeDeleted,
        },
      })
    },

    /**
     * Searches organizations by name or slug.
     *
     * @param params - The search query and optional limit.
     * @returns A result containing matching organizations, or an error.
     */
    search(params: { query: string; limit?: number; status?: string }) {
      return adminRequest<AdminSearchResponse<AdminOrganization>>(runtime, {
        method: 'GET',
        path: '/organizations/search',
        query: params,
      })
    },

    /**
     * Updates an organization.
     *
     * @param orgId - The ID of the organization to update.
     * @param body - The fields to update.
     * @returns A result containing the updated organization, or an error.
     */
    update(orgId: string, body: AdminOrganizationUpdateParams) {
      return adminRequest<AdminOrganization>(runtime, {
        method: 'PATCH',
        path: `/organizations/${orgId}`,
        body,
      })
    },

    /**
     * Soft-deletes an organization. The record is retained in the database and
     * remains visible to admins via `include_deleted`. Use `purge` to hard-delete.
     *
     * @param orgId - The ID of the organization to delete.
     * @param options - Optional: deletedBy, reason.
     * @returns A result containing a deletion tombstone, or an error.
     */
    delete(orgId: string, options?: { deletedBy?: string; reason?: string }) {
      return adminRequest<AdminDeletedOrganization>(runtime, {
        method: 'DELETE',
        path: `/organizations/${orgId}`,
        query: options
          ? {
              deleted_by: options.deletedBy,
              reason: options.reason,
            }
          : undefined,
      })
    },

    /**
     * Permanently removes an organization record from the database. Cannot be undone.
     * Use `delete` instead to soft-delete and retain the record.
     *
     * @param orgId - The ID of the organization to purge.
     * @param options - Optional: deletedBy (admin user ID, logged only).
     * @returns A result containing a deletion tombstone, or an error.
     */
    purge(orgId: string, options?: { deletedBy?: string }) {
      return adminRequest<AdminDeletedOrganization>(runtime, {
        method: 'DELETE',
        path: `/organizations/${orgId}/purge`,
        query: options?.deletedBy
          ? { deleted_by: options.deletedBy }
          : undefined,
      })
    },

    /**
     * Restores a soft-deleted organization (clears the tombstone, re-opens closed
     * memberships, re-activates the Billing customer). Returns the live organization.
     */
    restore(orgId: string) {
      return adminRequest<AdminOrganization>(runtime, {
        method: 'POST',
        path: `/organizations/${orgId}/restore`,
      })
    },

    /**
     * Returns memberships for an organization.
     *
     * @param orgId - The ID of the organization.
     * @param params - Optional pagination parameters.
     * @returns A result containing a list object of memberships, or an error.
     */
    listMemberships(orgId: string, params?: CursorPageParams) {
      return adminRequest<AdminListResponse<AdminMembership>>(runtime, {
        method: 'GET',
        path: `/organizations/${orgId}/memberships`,
        query: toCursorQuery(params),
      })
    },

    /**
     * Creates a membership for a user in an organization.
     *
     * @param orgId - The ID of the organization.
     * @param params - The user ID and optional role/status.
     * @returns A result containing the created membership, or an error.
     */
    createMembership(
      orgId: string,
      params: { userId: string; role?: string; status?: string }
    ) {
      return adminRequest<AdminMembership>(runtime, {
        method: 'POST',
        path: `/organizations/${orgId}/memberships`,
        body: {
          user_id: params.userId,
          role: params.role,
          status: params.status,
        },
      })
    },

    /**
     * Completes enrollment setup for an organization.
     * All required fields are enforced server-side.
     *
     * @param params - Organization ID and all required enrollment fields.
     * @returns A result containing the updated organization, or an error.
     */
    setup(params: AdminOrgSetupParams) {
      return adminRequest<AdminOrganization>(runtime, {
        method: 'POST',
        path: '/organizations/setup',
        body: params,
      })
    },

    /**
     * Lists invite tokens for an organization.
     *
     * @param orgId - The ID of the organization.
     * @param params - Optional pagination parameters.
     * @returns A result containing a list of invite tokens, or an error.
     */
    listInvites(orgId: string, params?: CursorPageParams) {
      return adminRequest<AdminListResponse<AdminInviteToken>>(runtime, {
        method: 'GET',
        path: `/organizations/${orgId}/invites`,
        query: toCursorQuery(params),
      })
    },

    /**
     * Creates an invite token for an organization.
     *
     * @param orgId - The ID of the organization.
     * @param params - The invitee email and optional role.
     * @returns A result containing the created invite token, or an error.
     */
    createInvite(orgId: string, params: AdminInviteCreateParams) {
      return adminRequest<AdminInviteToken>(runtime, {
        method: 'POST',
        path: `/organizations/${orgId}/invites`,
        body: params,
      })
    },

    /**
     * Revokes a pending invite token.
     *
     * @param orgId - The ID of the organization.
     * @param inviteId - The ID of the invite token to revoke.
     * @returns A result containing the revoked invite token, or an error.
     */
    revokeInvite(orgId: string, inviteId: string) {
      return adminRequest<AdminInviteToken>(runtime, {
        method: 'DELETE',
        path: `/organizations/${orgId}/invites/${inviteId}`,
      })
    },

    /**
     * `$876.locations.*` — an organization's sites (HQ, branches, offices).
     * Session-tier org routes; the admin tier's internal key bypasses the
     * membership guard.
     */
    locations: {
      /** Creates a location within an organization. */
      create(orgId: string, params: AdminOrgLocationCreateParams) {
        return adminRequest<AdminOrgLocation>(runtime, {
          method: 'POST',
          path: `/organizations/${orgId}/locations`,
          body: params,
        })
      },

      /** Returns all locations for an organization. */
      list(orgId: string) {
        return adminRequest<AdminListResponse<AdminOrgLocation>>(runtime, {
          method: 'GET',
          path: `/organizations/${orgId}/locations`,
        })
      },

      /** Retrieves a location by ID. */
      retrieve(orgId: string, locationId: string) {
        return adminRequest<AdminOrgLocation>(runtime, {
          method: 'GET',
          path: `/organizations/${orgId}/locations/${locationId}`,
        })
      },

      /** Updates a location. */
      update(
        orgId: string,
        locationId: string,
        body: AdminOrgLocationUpdateParams
      ) {
        return adminRequest<AdminOrgLocation>(runtime, {
          method: 'PATCH',
          path: `/organizations/${orgId}/locations/${locationId}`,
          body,
        })
      },

      /** Soft-deletes a location. */
      delete(orgId: string, locationId: string) {
        return adminRequest<AdminDeletedOrgLocation>(runtime, {
          method: 'DELETE',
          path: `/organizations/${orgId}/locations/${locationId}`,
        })
      },
    },

    /**
     * `$876.contacts.*` — an organization's contact people. Contacts may
     * be linked to a platform member (`user_id`) or stand alone as external
     * (non-member) contacts.
     */
    contacts: {
      /** Creates a contact for an organization. */
      create(orgId: string, params: AdminOrgContactCreateParams) {
        return adminRequest<AdminOrgContact>(runtime, {
          method: 'POST',
          path: `/organizations/${orgId}/contacts`,
          body: params,
        })
      },

      /** Returns all contacts for an organization (primary first). */
      list(orgId: string) {
        return adminRequest<AdminListResponse<AdminOrgContact>>(runtime, {
          method: 'GET',
          path: `/organizations/${orgId}/contacts`,
        })
      },

      /** Retrieves a contact by ID. */
      retrieve(orgId: string, contactId: string) {
        return adminRequest<AdminOrgContact>(runtime, {
          method: 'GET',
          path: `/organizations/${orgId}/contacts/${contactId}`,
        })
      },

      /** Updates a contact. */
      update(
        orgId: string,
        contactId: string,
        body: AdminOrgContactUpdateParams
      ) {
        return adminRequest<AdminOrgContact>(runtime, {
          method: 'PATCH',
          path: `/organizations/${orgId}/contacts/${contactId}`,
          body,
        })
      },

      /** Soft-deletes a contact. */
      delete(orgId: string, contactId: string) {
        return adminRequest<AdminDeletedOrgContact>(runtime, {
          method: 'DELETE',
          path: `/organizations/${orgId}/contacts/${contactId}`,
        })
      },
    },

    /**
     * `$876.departments.*` — an organization's departments (nested via
     * `parent_department_id`).
     */
    departments: {
      /** Creates a department within an organization. */
      create(orgId: string, params: AdminOrgDepartmentCreateParams) {
        return adminRequest<AdminOrgDepartment>(runtime, {
          method: 'POST',
          path: `/organizations/${orgId}/departments`,
          body: params,
        })
      },

      /** Returns all departments for an organization. */
      list(orgId: string) {
        return adminRequest<AdminListResponse<AdminOrgDepartment>>(runtime, {
          method: 'GET',
          path: `/organizations/${orgId}/departments`,
        })
      },

      /** Retrieves a department by ID. */
      retrieve(orgId: string, departmentId: string) {
        return adminRequest<AdminOrgDepartment>(runtime, {
          method: 'GET',
          path: `/organizations/${orgId}/departments/${departmentId}`,
        })
      },

      /** Updates a department. */
      update(
        orgId: string,
        departmentId: string,
        body: AdminOrgDepartmentUpdateParams
      ) {
        return adminRequest<AdminOrgDepartment>(runtime, {
          method: 'PATCH',
          path: `/organizations/${orgId}/departments/${departmentId}`,
          body,
        })
      },

      /** Soft-deletes a department. */
      delete(orgId: string, departmentId: string) {
        return adminRequest<AdminDeletedOrgDepartment>(runtime, {
          method: 'DELETE',
          path: `/organizations/${orgId}/departments/${departmentId}`,
        })
      },
    },

    /**
     * `$876.positions.*` — an organization's positions (designation catalog).
     */
    positions: {
      /** Creates a position within an organization. */
      create(orgId: string, params: AdminOrgPositionCreateParams) {
        return adminRequest<AdminOrgPosition>(runtime, {
          method: 'POST',
          path: `/organizations/${orgId}/positions`,
          body: params,
        })
      },

      /** Returns all positions for an organization. */
      list(orgId: string, query?: { status?: string }) {
        const suffix = query?.status ? `?status=${query.status}` : ''
        return adminRequest<AdminListResponse<AdminOrgPosition>>(runtime, {
          method: 'GET',
          path: `/organizations/${orgId}/positions${suffix}`,
        })
      },

      /** Retrieves a position by ID. */
      retrieve(orgId: string, positionId: string) {
        return adminRequest<AdminOrgPosition>(runtime, {
          method: 'GET',
          path: `/organizations/${orgId}/positions/${positionId}`,
        })
      },

      /** Updates a position. */
      update(
        orgId: string,
        positionId: string,
        body: AdminOrgPositionUpdateParams
      ) {
        return adminRequest<AdminOrgPosition>(runtime, {
          method: 'PATCH',
          path: `/organizations/${orgId}/positions/${positionId}`,
          body,
        })
      },

      /** Deletes a position. */
      delete(orgId: string, positionId: string) {
        return adminRequest<AdminDeletedOrgPosition>(runtime, {
          method: 'DELETE',
          path: `/organizations/${orgId}/positions/${positionId}`,
        })
      },

      /** Lists the employee profiles holding a position. */
      members(orgId: string, positionId: string) {
        return adminRequest<AdminListResponse<AdminEmployeeProfile>>(runtime, {
          method: 'GET',
          path: `/organizations/${orgId}/positions/${positionId}/members`,
        })
      },
    },

    /**
     * `$876.employees.*` — employment records (1:1 with memberships):
     * job title, department, location, manager, SCIM enterprise fields.
     */
    employees: {
      /** Creates the employee profile for an org membership. */
      create(orgId: string, params: AdminEmployeeProfileCreateParams) {
        return adminRequest<AdminEmployeeProfile>(runtime, {
          method: 'POST',
          path: `/organizations/${orgId}/employees`,
          body: params,
        })
      },

      /** Returns all employee profiles for an organization. */
      list(orgId: string) {
        return adminRequest<AdminListResponse<AdminEmployeeProfile>>(runtime, {
          method: 'GET',
          path: `/organizations/${orgId}/employees`,
        })
      },

      /** Retrieves an employee profile by ID. */
      retrieve(orgId: string, profileId: string) {
        return adminRequest<AdminEmployeeProfile>(runtime, {
          method: 'GET',
          path: `/organizations/${orgId}/employees/${profileId}`,
        })
      },

      /** Updates an employee profile. */
      update(
        orgId: string,
        profileId: string,
        body: AdminEmployeeProfileUpdateParams
      ) {
        return adminRequest<AdminEmployeeProfile>(runtime, {
          method: 'PATCH',
          path: `/organizations/${orgId}/employees/${profileId}`,
          body,
        })
      },

      /** Soft-deletes an employee profile. */
      delete(orgId: string, profileId: string) {
        return adminRequest<AdminDeletedEmployeeProfile>(runtime, {
          method: 'DELETE',
          path: `/organizations/${orgId}/employees/${profileId}`,
        })
      },

      /**
       * Projects HR directory fields into a member's work profile.
       * Idempotent under same-or-newer `source_revision` semantics.
       */
      projectWorkProfile(
        orgId: string,
        membershipId: string,
        body: AdminWorkProfileProjectionParams
      ) {
        return adminRequest<AdminEmployeeProfile>(runtime, {
          method: 'PUT',
          path: `/organizations/${orgId}/members/${membershipId}/work-profile/projection`,
          body,
        })
      },

      /** Releases a member's work profile back to enterprise authority. */
      releaseWorkProfile(orgId: string, membershipId: string) {
        return adminRequest<AdminEmployeeProfile>(runtime, {
          method: 'POST',
          path: `/organizations/${orgId}/members/${membershipId}/work-profile/release`,
        })
      },
    },

    subscriptions: {
      /**
       * `$876.organizations.subscriptions.*` — org-to-app entitlement (GET /organizations/{id}/apps).
       * Distinct from top-level `$876.subscriptions.*` (GET /billing/subscriptions) which are platform billing records.
       * Create an org's app subscription (idempotent).
       */
      create(
        orgId: string,
        params: { appId?: string; appSlug?: string; priceId?: string }
      ) {
        return adminRequest<AdminSubscription>(runtime, {
          method: 'POST',
          path: `/organizations/${orgId}/apps`,
          body: {
            app_id: params.appId,
            app_slug: params.appSlug,
            price_id: params.priceId,
          },
        })
      },

      update(
        orgId: string,
        appId: string,
        body: {
          status?: AdminSubscriptionStatus
          price_id?: string
          cancel_at_period_end?: boolean
        }
      ) {
        return adminRequest<AdminSubscription>(runtime, {
          method: 'PATCH',
          path: `/organizations/${orgId}/apps/${appId}`,
          body,
        })
      },

      list: ((
        params:
          | {
              organizationId: string
              status?: AdminSubscriptionStatus
              organizationIds?: never
            }
          | {
              organizationIds: string[]
              organizationId?: never
              status?: never
            }
      ) => {
        if ('organizationIds' in params && params.organizationIds) {
          return adminRequest<AdminSubscriptionBatch>(runtime, {
            method: 'GET',
            path: '/organizations/app-access/batch',
            query: { organization_ids: params.organizationIds.join(',') },
          })
        }
        return adminRequest<AdminSubscription[]>(runtime, {
          method: 'GET',
          path: `/organizations/${params.organizationId}/apps`,
          query: { status: params.status },
        })
      }) as {
        (params: {
          organizationIds: string[]
          organizationId?: never
          status?: never
        }): Promise<AdminResult<AdminSubscriptionBatch>>
        (params: {
          organizationId: string
          status?: AdminSubscriptionStatus
          organizationIds?: never
        }): Promise<AdminResult<AdminSubscription[]>>
      },

      retrieve(
        params:
          | { organizationId: string; appId: string; appSlug?: never }
          | { organizationId: string; appSlug: string; appId?: never }
      ) {
        if ('appSlug' in params) {
          return adminRequest<AdminSubscription>(runtime, {
            method: 'GET',
            path: `/organizations/${params.organizationId}/apps/by-slug/${params.appSlug}`,
          })
        }
        return adminRequest<AdminSubscription>(runtime, {
          method: 'GET',
          path: `/organizations/${params.organizationId}/apps/${params.appId}`,
        })
      },
    },

    /** The org-level permission catalog for building custom roles. */
    permissions: {
      /** Retrieves the grouped org permission catalog. */
      retrieve() {
        return adminRequest<AdminPermissionCatalog>(runtime, {
          method: 'GET',
          path: '/organizations/permissions/catalog',
        })
      },
    },

    /**
     * Org roles: seeded system roles (immutable) plus the org's custom roles.
     */
    roles: {
      /** Creates a custom role in an organization. */
      create(orgId: string, params: AdminOrgRoleCreateParams) {
        return adminRequest<AdminOrgRole>(runtime, {
          method: 'POST',
          path: `/organizations/${orgId}/roles`,
          body: params,
        })
      },

      /** Returns an organization's roles (system roles first). */
      list(orgId: string) {
        return adminRequest<AdminListResponse<AdminOrgRole>>(runtime, {
          method: 'GET',
          path: `/organizations/${orgId}/roles`,
        })
      },

      /** Retrieves a role by ID. */
      retrieve(orgId: string, roleId: string) {
        return adminRequest<AdminOrgRole>(runtime, {
          method: 'GET',
          path: `/organizations/${orgId}/roles/${roleId}`,
        })
      },

      /** Updates a custom role (system roles are immutable). */
      update(orgId: string, roleId: string, params: AdminOrgRoleUpdateParams) {
        return adminRequest<AdminOrgRole>(runtime, {
          method: 'PATCH',
          path: `/organizations/${orgId}/roles/${roleId}`,
          body: params,
        })
      },

      /** Deletes an unused custom role. */
      delete(orgId: string, roleId: string) {
        return adminRequest<AdminDeletedOrgRole>(runtime, {
          method: 'DELETE',
          path: `/organizations/${orgId}/roles/${roleId}`,
        })
      },
    },

    /**
     * `$876.identity.*` — HR-bounded Core identity provisioning. HR never
     * writes Core tables; it calls these operations and Core owns the write.
     */
    identity: {
      /**
       * Links an existing 876 user (by id or verified email) to an active
       * membership, creating the membership only if absent. Never creates a
       * user. Idempotent.
       */
      link(orgId: string, params: AdminIdentityLinkParams) {
        return adminRequest<AdminMembership>(runtime, {
          method: 'POST',
          path: `/organizations/${orgId}/identity/link`,
          body: params,
        })
      },

      /** Invites by email through the existing invite flow. */
      invite(orgId: string, params: AdminIdentityInviteParams) {
        return adminRequest<AdminInviteToken>(runtime, {
          method: 'POST',
          path: `/organizations/${orgId}/identity/invite`,
          body: params,
        })
      },

      /** Organization-only suspend: effective app permissions resolve to none. */
      suspend(
        orgId: string,
        membershipId: string,
        params?: AdminIdentitySuspendParams
      ) {
        return adminRequest<AdminMembership>(runtime, {
          method: 'POST',
          path: `/organizations/${orgId}/memberships/${membershipId}/suspend`,
          body: params ?? {},
        })
      },

      /** Organization-only reinstate: a suspended membership returns to active. */
      reinstate(
        orgId: string,
        membershipId: string,
        params?: AdminIdentitySuspendParams
      ) {
        return adminRequest<AdminMembership>(runtime, {
          method: 'POST',
          path: `/organizations/${orgId}/memberships/${membershipId}/reinstate`,
          body: params ?? {},
        })
      },
    },

    /** An organization's member directory (memberships + user identity). */
    members: {
      /** Creates an active membership for an existing platform user. */
      create(orgId: string, params: { userId: string; role: string }) {
        return adminRequest<AdminMembership>(runtime, {
          method: 'POST',
          path: `/organizations/${orgId}/memberships`,
          body: {
            user_id: params.userId,
            role: params.role,
            status: 'active',
          },
        })
      },

      /** Returns an organization's members. */
      list(
        orgId: string,
        params?: CursorPageParams & { q?: string }
      ) {
        return adminRequest<AdminListResponse<AdminOrgMember>>(runtime, {
          method: 'GET',
          path: `/organizations/${orgId}/members`,
          query: { ...toCursorQuery(params), q: params?.q },
        })
      },

      /** Changes a member's org role (by role name, system or custom). */
      update(orgId: string, membershipId: string, params: { role: string }) {
        return adminRequest<AdminOrgMember>(runtime, {
          method: 'PATCH',
          path: `/organizations/${orgId}/members/${membershipId}`,
          body: params,
        })
      },

      /** Soft-deletes a member from an organization. */
      delete(orgId: string, membershipId: string) {
        return adminRequest<AdminDeletedOrgMember>(runtime, {
          method: 'DELETE',
          path: `/organizations/${orgId}/members/${membershipId}`,
        })
      },
    },

    /**
     * Per-member app assignments (user→app grants inside a provisioned org).
     */
    appAssignments: {
      /** Assigns a member to a provisioned app. */
      create(orgId: string, params: AdminAppAssignmentCreateParams) {
        return adminRequest<AdminAppAssignment>(runtime, {
          method: 'POST',
          path: `/organizations/${orgId}/app-assignments`,
          body: params,
        })
      },

      /** Returns an organization's app assignments. */
      list(
        orgId: string,
        params?: {
          userId?: string
          appId?: string
          includeRevoked?: boolean
        }
      ) {
        return adminRequest<AdminListResponse<AdminAppAssignment>>(runtime, {
          method: 'GET',
          path: `/organizations/${orgId}/app-assignments`,
          query: {
            user_id: params?.userId,
            app_id: params?.appId,
            include_revoked: params?.includeRevoked,
          },
        })
      },

      /** Revokes an app assignment (returns it with `status: "revoked"`). */
      revoke(orgId: string, assignmentId: string) {
        return adminRequest<AdminAppAssignment>(runtime, {
          method: 'DELETE',
          path: `/organizations/${orgId}/app-assignments/${assignmentId}`,
        })
      },
    },
  }
}
