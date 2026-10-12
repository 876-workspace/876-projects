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
  docsImpactPolicy: string
  reconciliationPolicy?: string | null
  developmentLinkPolicy?: string | null
  childResultVisibility: string
  repositoryBootstrapPolicy: string
  transcriptCapture: string
  traceCapture: string
  captureMainAgent: boolean
  captureSubagents: boolean
  transcriptRetentionDays: number | null
  traceRetentionDays: number | null
  captureToolPayloads: boolean
  workItemRoles: unknown
  createdAt: bigint
  updatedAt: bigint
}): DevelopmentTrackingPolicy {
  return developmentTrackingPolicySchema.parse({
    ...row,
    object: 'projects.development-tracking-policy',
    // Legacy rows pre-date v2 columns; defaults preserve v1 semantics.
    policyVersion: row.policyVersion ?? 1,
    reconciliationPolicy: row.reconciliationPolicy ?? 'recommended',
    developmentLinkPolicy: row.developmentLinkPolicy ?? 'when-known',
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
