import { adminRequest } from '../request.js'
import type { AdminRuntime } from '../runtime.js'

export type AdminPolicyRuleCondition = {
  attribute: 'department' | 'position' | 'location' | 'employment-type' | 'managed-by'
  operator: 'in' | 'not-in'
  values: string[]
}

export type AdminAccessPolicyRule =
  | { all: AdminPolicyRuleCondition[] }
  | { any: AdminPolicyRuleCondition[] }

export type AdminAccessPolicy = {
  object: 'org_access_policy'
  id: string
  organization_id: string
  name: string
  description: string | null
  status: string
  target_group_id: string
  rule: AdminAccessPolicyRule
  created_by: string | null
  updated_by: string | null
  created_at: number
  updated_at: number
}

export type AdminPolicyMemberReason = {
  condition: AdminPolicyRuleCondition
  matched: boolean
  actual: string | null
}

export type AdminPolicyMemberEvaluation = {
  membership_id: string
  matched: boolean
  action: 'add' | 'remove' | 'none'
  reasons: AdminPolicyMemberReason[]
}

export type AdminAccessPolicyReconciliation = {
  object: 'org_access_policy_reconciliation'
  policy_id: string
  organization_id: string
  group_id: string
  invalid_rule: boolean
  to_add: string[]
  to_remove: string[]
  unchanged: string[]
  details: AdminPolicyMemberEvaluation[]
}

export type AdminAccessPolicyExplanation = {
  object: 'org_access_policy_explanation'
  policy_id: string
  organization_id: string
  membership_id: string
  matched: boolean
  invalid_rule: boolean
  reasons: AdminPolicyMemberReason[]
}

type ListResponse<T> = {
  object: 'list'
  data: T[]
  has_more: boolean
  url: string
  total_count?: number | null
}

type AccessPolicyCreate = {
  name: string
  description?: string | null
  status?: 'active' | 'paused' | 'archived'
  target_group_id: string
  rule: AdminAccessPolicyRule
}

type AccessPolicyUpdate = {
  name?: string
  description?: string | null
  status?: 'active' | 'paused' | 'archived'
  target_group_id?: string
  rule?: AdminAccessPolicyRule
}

/** Organization access policies at operator authority. */
export function createAdminAccessPoliciesResource(runtime: AdminRuntime) {
  const accessPolicies = {
    list(orgId: string, query: { status?: 'active' | 'paused' | 'archived' } = {}) {
      return adminRequest<ListResponse<AdminAccessPolicy>>(runtime, {
        method: 'GET',
        path: `/organizations/${orgId}/access-policies`,
        query: { status: query.status },
      })
    },
    create(orgId: string, body: AccessPolicyCreate) {
      return adminRequest<AdminAccessPolicy>(runtime, {
        method: 'POST',
        path: `/organizations/${orgId}/access-policies`,
        body,
      })
    },
    retrieve(orgId: string, policyId: string) {
      return adminRequest<AdminAccessPolicy>(runtime, {
        method: 'GET',
        path: `/organizations/${orgId}/access-policies/${policyId}`,
      })
    },
    update(orgId: string, policyId: string, body: AccessPolicyUpdate) {
      return adminRequest<AdminAccessPolicy>(runtime, {
        method: 'PATCH',
        path: `/organizations/${orgId}/access-policies/${policyId}`,
        body,
      })
    },
    delete(orgId: string, policyId: string) {
      return adminRequest<{ object: 'org_access_policy'; id: string; deleted: true }>(runtime, {
        method: 'DELETE',
        path: `/organizations/${orgId}/access-policies/${policyId}`,
      })
    },
    preview(orgId: string, policyId: string) {
      return adminRequest<AdminAccessPolicyReconciliation>(runtime, {
        method: 'POST',
        path: `/organizations/${orgId}/access-policies/${policyId}/preview`,
      })
    },
    reconcile(orgId: string, policyId: string) {
      return adminRequest<AdminAccessPolicyReconciliation>(runtime, {
        method: 'POST',
        path: `/organizations/${orgId}/access-policies/${policyId}/reconcile`,
      })
    },
    explain(orgId: string, policyId: string, membershipId: string) {
      return adminRequest<AdminAccessPolicyExplanation>(runtime, {
        method: 'GET',
        path: `/organizations/${orgId}/access-policies/${policyId}/explain`,
        query: { membership_id: membershipId },
      })
    },
  }

  return { accessPolicies }
}
