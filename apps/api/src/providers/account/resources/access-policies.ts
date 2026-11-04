import { sendAuthRequest } from '@876/projects/shared/account/request'
import type { SdkRuntime } from '@876/projects/shared/account/request'
import type { RequestOptions, Result } from '@876/projects/shared/account/types/api'
import {
  sdk876AccessPolicyCreateParamsSchema,
  sdk876AccessPolicyExplanationSchema,
  sdk876AccessPolicyListSchema,
  sdk876AccessPolicyReconciliationSchema,
  sdk876AccessPolicySchema,
  sdk876AccessPolicyUpdateParamsSchema,
  sdk876DeletedAccessPolicySchema,
  type AccessPolicy,
  type AccessPolicyCreateParams,
  type AccessPolicyExplanation,
  type AccessPolicyList,
  type AccessPolicyReconciliation,
  type AccessPolicyStatus,
  type AccessPolicyUpdateParams,
  type DeletedAccessPolicy,
} from '@876/projects/shared/account/types/access-policies'
import { validateParams } from '@876/projects/shared/account/validation'

/**
 * Organization access policies — automation that keeps group membership in
 * sync with directory attributes. Policies only manage group membership;
 * groups remain the only thing that grants app access. Reads need an active
 * organization membership; writes need `members:manage` and `apps:assign`.
 */
export function createAccessPoliciesResources(runtime: SdkRuntime) {
  const accessPolicies = {
    /**
     * Lists the access policies of one organization.
     *
     * @see GET /organizations/{org_id}/access-policies
     */
    list(
      orgId: string,
      params: { status?: AccessPolicyStatus } = {},
      requestOptions?: RequestOptions
    ): Promise<Result<AccessPolicyList>> {
      const query = new URLSearchParams()
      if (params.status) query.set('status', params.status)
      const suffix = query.size > 0 ? `?${query.toString()}` : ''

      return sendAuthRequest(
        runtime,
        'GET',
        `/organizations/${encodeURIComponent(orgId)}/access-policies${suffix}`,
        undefined,
        sdk876AccessPolicyListSchema,
        requestOptions
      )
    },

    /**
     * Creates an access policy targeting one group. Requires
     * `members:manage` and `apps:assign`.
     *
     * @see POST /organizations/{org_id}/access-policies
     */
    create(
      orgId: string,
      params: AccessPolicyCreateParams,
      requestOptions?: RequestOptions
    ): Promise<Result<AccessPolicy>> {
      const validation = validateParams(
        sdk876AccessPolicyCreateParamsSchema,
        params
      )
      if (validation.error) return Promise.resolve(validation)

      return sendAuthRequest(
        runtime,
        'POST',
        `/organizations/${encodeURIComponent(orgId)}/access-policies`,
        validation.data,
        sdk876AccessPolicySchema,
        requestOptions
      )
    },

    /**
     * Returns one access policy.
     *
     * @see GET /organizations/{org_id}/access-policies/{policy_id}
     */
    retrieve(
      orgId: string,
      policyId: string,
      requestOptions?: RequestOptions
    ): Promise<Result<AccessPolicy>> {
      return sendAuthRequest(
        runtime,
        'GET',
        `/organizations/${encodeURIComponent(orgId)}/access-policies/${encodeURIComponent(policyId)}`,
        undefined,
        sdk876AccessPolicySchema,
        requestOptions
      )
    },

    /**
     * Updates an access policy. Requires `members:manage` and `apps:assign`.
     *
     * @see PATCH /organizations/{org_id}/access-policies/{policy_id}
     */
    update(
      orgId: string,
      policyId: string,
      params: AccessPolicyUpdateParams,
      requestOptions?: RequestOptions
    ): Promise<Result<AccessPolicy>> {
      const validation = validateParams(
        sdk876AccessPolicyUpdateParamsSchema,
        params
      )
      if (validation.error) return Promise.resolve(validation)

      return sendAuthRequest(
        runtime,
        'PATCH',
        `/organizations/${encodeURIComponent(orgId)}/access-policies/${encodeURIComponent(policyId)}`,
        validation.data,
        sdk876AccessPolicySchema,
        requestOptions
      )
    },

    /**
     * Deletes an access policy. Requires `members:manage` and `apps:assign`.
     *
     * @see DELETE /organizations/{org_id}/access-policies/{policy_id}
     */
    delete(
      orgId: string,
      policyId: string,
      requestOptions?: RequestOptions
    ): Promise<Result<DeletedAccessPolicy>> {
      return sendAuthRequest(
        runtime,
        'DELETE',
        `/organizations/${encodeURIComponent(orgId)}/access-policies/${encodeURIComponent(policyId)}`,
        undefined,
        sdk876DeletedAccessPolicySchema,
        requestOptions
      )
    },

    /**
     * Dry-runs reconciliation: returns the membership ids that would be
     * added, removed, or left unchanged, with per-member reasons. Writes
     * nothing.
     *
     * @see POST /organizations/{org_id}/access-policies/{policy_id}/preview
     */
    preview(
      orgId: string,
      policyId: string,
      requestOptions?: RequestOptions
    ): Promise<Result<AccessPolicyReconciliation>> {
      return sendAuthRequest(
        runtime,
        'POST',
        `/organizations/${encodeURIComponent(orgId)}/access-policies/${encodeURIComponent(policyId)}/preview`,
        undefined,
        sdk876AccessPolicyReconciliationSchema,
        requestOptions
      )
    },

    /**
     * Applies exactly the preview result idempotently. Requires
     * `members:manage` and `apps:assign`.
     *
     * @see POST /organizations/{org_id}/access-policies/{policy_id}/reconcile
     */
    reconcile(
      orgId: string,
      policyId: string,
      requestOptions?: RequestOptions
    ): Promise<Result<AccessPolicyReconciliation>> {
      return sendAuthRequest(
        runtime,
        'POST',
        `/organizations/${encodeURIComponent(orgId)}/access-policies/${encodeURIComponent(policyId)}/reconcile`,
        undefined,
        sdk876AccessPolicyReconciliationSchema,
        requestOptions
      )
    },

    /**
     * Returns the evaluator reasons for one membership against the policy
     * rule. Writes nothing.
     *
     * @see GET /organizations/{org_id}/access-policies/{policy_id}/explain
     */
    explain(
      orgId: string,
      policyId: string,
      membershipId: string,
      requestOptions?: RequestOptions
    ): Promise<Result<AccessPolicyExplanation>> {
      const query = new URLSearchParams()
      query.set('membership_id', membershipId)

      return sendAuthRequest(
        runtime,
        'GET',
        `/organizations/${encodeURIComponent(orgId)}/access-policies/${encodeURIComponent(policyId)}/explain?${query.toString()}`,
        undefined,
        sdk876AccessPolicyExplanationSchema,
        requestOptions
      )
    },
  }

  return { accessPolicies }
}
