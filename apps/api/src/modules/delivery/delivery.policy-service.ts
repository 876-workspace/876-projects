import type {
  DevelopmentTrackingPolicy,
  UpdateDevelopmentTrackingPolicyInput,
} from '@876/projects/contracts'
import { developmentTrackingPolicySchema } from '@876/projects/contracts'
import { getError } from '../../http/errors.js'
import type { ServiceResult } from '../../http/result.js'
import { generateId } from '../../platform/ids.js'
import {
  fromDbUnixSeconds,
  toDbUnixSeconds,
  nowUnixSeconds,
} from '../../platform/timestamps.js'
import * as projects from '../projects/index.js'
import { resolveEnabledTenant } from './delivery.service.js'
import * as repository from './delivery.policy-repository.js'

function serializePolicy(row: {
  id: string
  tenantId: string
  projectId: string
  policyVersion?: number | null
  trackingMode: string
  planPolicy: string
  nativeTaskSync: boolean
  briefPolicy: string
  reportPolicy: string
  verificationPolicy: string
  verificationReuse?: string | null
  docsImpactPolicy: string
  docsEnforcementPolicy?: string | null
  docsTier1Gate?: boolean | null
  docsRigor?: string | null
  docsSignoffPolicy?: string | null
  decisionApproval?: string | null
  reconciliationPolicy?: string | null
  developmentLinkPolicy?: string | null
  childResultVisibility: string
  repositoryBootstrapPolicy: string
  transcriptCapture: string
  traceCapture: string
  liveCapture: string
  captureMainAgent: boolean
  captureSubagents: boolean
  transcriptRetentionDays: number | null
  traceRetentionDays: number | null
  captureToolPayloads: boolean
  workItemRoles: unknown
  executionRules?: unknown
  createdAt: bigint
  updatedAt: bigint
}): DevelopmentTrackingPolicy {
  const version = row.policyVersion ?? 1
  return developmentTrackingPolicySchema.parse({
    ...row,
    object: 'projects.development-tracking-policy',
    // Legacy rows pre-date v2 columns. Version 1 always means genuine v1
    // semantics: the initial v2 migration backfilled 'required' onto rows
    // that never chose it, so reconciliation is forced back to
    // 'recommended' here (and by the corrections migration) instead of
    // trusting the stored value.
    policyVersion: version,
    reconciliationPolicy:
      version === 1 ? 'recommended' : (row.reconciliationPolicy ?? 'required'),
    developmentLinkPolicy: row.developmentLinkPolicy ?? 'when-known',
    docsEnforcementPolicy:
      version === 1 ? 'advisory' : (row.docsEnforcementPolicy ?? 'advisory'),
    docsTier1Gate: version === 1 ? false : (row.docsTier1Gate ?? true),
    docsRigor: row.docsRigor ?? 'lightweight',
    docsSignoffPolicy: row.docsSignoffPolicy ?? 'off',
    decisionApproval: row.decisionApproval ?? 'agent',
    verificationReuse: row.verificationReuse ?? 'allowed',
    executionRules: row.executionRules ?? [],
    createdAt: fromDbUnixSeconds(row.createdAt),
    updatedAt: fromDbUnixSeconds(row.updatedAt),
  })
}

async function resolveProject(organizationId: string, projectRef: string) {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error !== null) return { data: null, error: tenant.error }
  const project = await projects.retrieve(organizationId, projectRef)
  if (project.error !== null) return { data: null, error: project.error }
  return {
    data: { tenantId: tenant.data.id, projectId: project.data.id },
    error: null,
  }
}

export async function getDevelopmentPolicy(
  organizationId: string,
  projectRef: string
): Promise<ServiceResult<DevelopmentTrackingPolicy>> {
  const resolved = await resolveProject(organizationId, projectRef)
  if (resolved.error !== null) return { data: null, error: resolved.error }
  const timestamp = toDbUnixSeconds(nowUnixSeconds())
  const row = await repository.ensurePolicy({
    id: generateId('developmentTrackingPolicy'),
    tenantId: resolved.data.tenantId,
    projectId: resolved.data.projectId,
    timestamp,
  })
  return { data: serializePolicy(row), error: null }
}

export async function adoptTrackingPolicyVersion(
  organizationId: string,
  projectRef: string,
  policyVersion: 2
): Promise<ServiceResult<DevelopmentTrackingPolicy>> {
  const current = await getDevelopmentPolicy(organizationId, projectRef)
  if (current.error !== null) return current
  if (current.data.policyVersion === policyVersion) return current
  const resolved = await resolveProject(organizationId, projectRef)
  if (resolved.error !== null) return { data: null, error: resolved.error }
  // Adoption applies the v2 contract to the new fields while preserving
  // every other preference the project already chose.
  const row = await repository.updatePolicy(resolved.data.projectId, {
    policyVersion,
    reconciliationPolicy: 'required',
    developmentLinkPolicy: current.data.developmentLinkPolicy,
    updatedAt: toDbUnixSeconds(nowUnixSeconds()),
  })
  return { data: serializePolicy(row), error: null }
}

export async function updateDevelopmentPolicy(
  organizationId: string,
  projectRef: string,
  input: UpdateDevelopmentTrackingPolicyInput
): Promise<ServiceResult<DevelopmentTrackingPolicy>> {
  if (Object.keys(input).length === 0)
    return {
      data: null,
      error: getError('projects/invalid-request', {
        description:
          'At least one development tracking policy field is required.',
      }),
    }
  const current = await getDevelopmentPolicy(organizationId, projectRef)
  if (current.error !== null) return current
  const resolved = await resolveProject(organizationId, projectRef)
  if (resolved.error !== null) return { data: null, error: resolved.error }
  const row = await repository.updatePolicy(resolved.data.projectId, {
    ...input,
    updatedAt: toDbUnixSeconds(nowUnixSeconds()),
  })
  return { data: serializePolicy(row), error: null }
}
