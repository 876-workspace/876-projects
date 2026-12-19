import {
  DOCS_DEPTHS,
  DOCS_ENFORCEMENTS,
  DOCS_SCOPES,
  docsAgentRightsSchema,
  docsDiscoverySettingsSchema,
  docsEffectivePolicySchema,
  docsEnforcementRank,
  docsGateForPolicy,
  docsPolicyFloorSchema,
  docsPolicyRecordSchema,
  docsProfileSchema,
  docsPublishingSettingsSchema,
  docsScopeRank,
  docsVisibilitySchema,
  type DocsEffectivePolicy,
  type DocsEnforcement,
  type DocsOrganizationPolicyInput,
  type DocsPolicyField,
  type DocsPolicyFloor,
  type DocsPolicyRecord,
  type DocsPolicySettings,
  type DocsPolicySource,
  type DocsProjectPolicyInput,
  type DocsScope,
} from '@876/projects/contracts'
import { getError } from '../../http/errors.js'
import type { ServiceResult } from '../../http/result.js'
import * as projects from '../projects/index.js'
import * as tenants from '../tenants/index.js'
import * as repository from './docs.policy.repository.js'

/** Built-in default for an organization with no policy (D08). */
export const BUILT_IN_DOCS_POLICY = {
  enforcement: 'required',
  scope: 'contracts',
  profile: 'stripe',
  depth: 'standard',
  discovery: {
    adapters: {},
    sourceRoots: [],
    excludedPaths: [],
    openapiFiles: [],
    errorPrefixes: [],
    sdkOverrides: {},
  },
  agentRights: { draft: true, publish: false },
  publishing: { requireReview: false },
  defaultVisibility: 'internal',
} as const satisfies Omit<
  DocsEffectivePolicy,
  'object' | 'projectId' | 'floor' | 'gate' | 'sources'
>

/** Built-in floor: projects may relax to advisory but not disable docs. */
export const BUILT_IN_DOCS_FLOOR: DocsPolicyFloor = {
  enforcement: 'advisory',
  scope: 'contracts',
  allowDisabled: false,
}

function parseOr<T>(
  schema: { safeParse(value: unknown): { success: boolean; data?: T } },
  value: unknown
): T | null {
  if (value === null || value === undefined) return null
  const parsed = schema.safeParse(value)
  return parsed.success ? (parsed.data as T) : null
}

/** Stored settings of a row, ignoring values that no longer parse. */
export function rowSettings(
  row: repository.DocsPolicyRow | null
): DocsPolicySettings {
  if (!row) return {}
  const pick = <T extends string>(
    values: readonly T[],
    value: string | null
  ) =>
    value && (values as readonly string[]).includes(value) ? (value as T) : null
  return {
    enforcement: pick(DOCS_ENFORCEMENTS, row.enforcement),
    scope: pick(DOCS_SCOPES, row.scope),
    profile: parseOr(docsProfileSchema, row.profile),
    depth: pick(DOCS_DEPTHS, row.depth),
    discovery: parseOr(docsDiscoverySettingsSchema, row.discovery),
    agentRights: parseOr(docsAgentRightsSchema, row.agentRights),
    publishing: parseOr(docsPublishingSettingsSchema, row.publishing),
    defaultVisibility: parseOr(docsVisibilitySchema, row.defaultVisibility),
  }
}

export function rowFloor(
  row: repository.DocsPolicyRow | null
): DocsPolicyFloor {
  return parseOr(docsPolicyFloorSchema, row?.floor) ?? BUILT_IN_DOCS_FLOOR
}

function meetsFloor(
  floor: DocsPolicyFloor,
  enforcement: DocsEnforcement
): boolean {
  if (enforcement === 'disabled') return floor.allowDisabled
  return (
    docsEnforcementRank(enforcement) >= docsEnforcementRank(floor.enforcement)
  )
}

/**
 * The effective policy: each field from the project, else the organization,
 * else the built-in default, with its source. A stored project value that
 * has fallen below a later, stricter floor resolves to the floor.
 */
export function computeEffectivePolicy(input: {
  projectId: string | null
  organization: DocsPolicySettings
  project: DocsPolicySettings
  floor: DocsPolicyFloor
}): DocsEffectivePolicy {
  const sources = {} as Record<DocsPolicyField, DocsPolicySource>
  const field = <K extends DocsPolicyField>(
    key: K
  ): NonNullable<DocsPolicySettings[K]> => {
    const fromProject = input.projectId ? input.project[key] : null
    if (fromProject !== null && fromProject !== undefined) {
      sources[key] = 'project'
      return fromProject as NonNullable<DocsPolicySettings[K]>
    }
    const fromOrganization = input.organization[key]
    if (fromOrganization !== null && fromOrganization !== undefined) {
      sources[key] = 'organization'
      return fromOrganization as NonNullable<DocsPolicySettings[K]>
    }
    sources[key] = 'built-in'
    return BUILT_IN_DOCS_POLICY[key] as NonNullable<DocsPolicySettings[K]>
  }
  let enforcement = field('enforcement')
  if (
    sources.enforcement === 'project' &&
    !meetsFloor(input.floor, enforcement)
  ) {
    enforcement = input.floor.enforcement
    sources.enforcement = 'organization'
  }
  let scope = field('scope')
  if (
    sources.scope === 'project' &&
    docsScopeRank(scope) < docsScopeRank(input.floor.scope)
  ) {
    scope = input.floor.scope
    sources.scope = 'organization'
  }
  const discovery = docsDiscoverySettingsSchema.parse(field('discovery'))
  return docsEffectivePolicySchema.parse({
    object: 'projects.docs-effective-policy',
    projectId: input.projectId,
    enforcement,
    scope,
    profile: field('profile'),
    depth: field('depth'),
    discovery,
    agentRights: field('agentRights'),
    publishing: field('publishing'),
    defaultVisibility: field('defaultVisibility'),
    floor: input.floor,
    gate: docsGateForPolicy({ enforcement, scope }),
    sources,
  })
}

/** The policy in force for a project (or the organization when projectId is null). */
export async function resolveDocsPolicy(
  tenantId: string,
  projectId: string | null
): Promise<DocsEffectivePolicy> {
  const rows = await repository.findPolicyRows(tenantId, projectId)
  return computeEffectivePolicy({
    projectId,
    organization: rowSettings(rows.organization),
    project: rowSettings(rows.project),
    floor: rowFloor(rows.organization),
  })
}

/**
 * Why a project value is refused: below the organization floor. Null when
 * the values are allowed.
 */
export function floorViolation(
  floor: DocsPolicyFloor,
  values: { enforcement?: DocsEnforcement | null; scope?: DocsScope | null }
): string | null {
  if (values.enforcement === 'disabled' && !floor.allowDisabled)
    return 'Your organization does not allow projects to disable documentation.'
  if (values.enforcement && !meetsFloor(floor, values.enforcement))
    return `Enforcement must be at least ${floor.enforcement}, the organization floor.`
  if (values.scope && docsScopeRank(values.scope) < docsScopeRank(floor.scope))
    return `Scope must be at least ${floor.scope}, the organization floor.`
  return null
}

function serializeRecord(
  projectId: string | null,
  row: repository.DocsPolicyRow | null
): DocsPolicyRecord {
  return docsPolicyRecordSchema.parse({
    object: 'projects.docs-policy',
    projectId,
    settings: rowSettings(row),
    floor: projectId ? null : parseOr(docsPolicyFloorSchema, row?.floor),
    updatedAt: row ? Number(row.updatedAt) : null,
  })
}

async function tenantFor(organizationId: string) {
  const tenant = await tenants.resolveTenant(organizationId)
  return tenant
    ? { data: tenant, error: null }
    : { data: null, error: getError('projects/tenant-not-found') }
}

async function projectScope(organizationId: string, projectRef: string) {
  const tenant = await tenantFor(organizationId)
  if (!tenant.data) return tenant
  const project = await projects.resolveProject(tenant.data.id, projectRef)
  if (!project)
    return { data: null, error: getError('projects/project-not-found') }
  return {
    data: { tenantId: tenant.data.id, projectId: project.id },
    error: null,
  }
}

function invalid(description: string) {
  return {
    data: null,
    error: getError('projects/invalid-request', {
      message: description,
      description,
    }),
  }
}

export async function retrieveOrganizationPolicy(
  organizationId: string
): Promise<ServiceResult<DocsPolicyRecord>> {
  const tenant = await tenantFor(organizationId)
  if (!tenant.data) return tenant
  const rows = await repository.findPolicyRows(tenant.data.id, null)
  return { data: serializeRecord(null, rows.organization), error: null }
}

export async function updateOrganizationPolicy(
  organizationId: string,
  input: DocsOrganizationPolicyInput,
  updatedBy: string | null
): Promise<ServiceResult<DocsPolicyRecord>> {
  const tenant = await tenantFor(organizationId)
  if (!tenant.data) return tenant
  const floor =
    input.floor === undefined
      ? rowFloor(
          (await repository.findPolicyRows(tenant.data.id, null)).organization
        )
      : (input.floor ?? BUILT_IN_DOCS_FLOOR)
  if (input.enforcement === 'disabled')
    return invalid(
      'The organization default cannot be disabled; allow projects to disable documentation in the floor instead.'
    )
  const violation = floorViolation(floor, input)
  if (violation)
    return invalid(
      violation.replace('the organization floor', 'the floor you set')
    )
  const row = await repository.upsertPolicyRow(
    tenant.data.id,
    null,
    input,
    updatedBy
  )
  return { data: serializeRecord(null, row), error: null }
}

export async function retrieveProjectPolicy(
  organizationId: string,
  projectRef: string
): Promise<ServiceResult<DocsPolicyRecord>> {
  const scope = await projectScope(organizationId, projectRef)
  if (!scope.data) return scope
  const rows = await repository.findPolicyRows(
    scope.data.tenantId,
    scope.data.projectId
  )
  return {
    data: serializeRecord(scope.data.projectId, rows.project),
    error: null,
  }
}

export async function updateProjectPolicy(
  organizationId: string,
  projectRef: string,
  input: DocsProjectPolicyInput,
  updatedBy: string | null
): Promise<ServiceResult<DocsPolicyRecord>> {
  const scope = await projectScope(organizationId, projectRef)
  if (!scope.data) return scope
  const rows = await repository.findPolicyRows(
    scope.data.tenantId,
    scope.data.projectId
  )
  const violation = floorViolation(rowFloor(rows.organization), input)
  if (violation) return invalid(violation)
  const row = await repository.upsertPolicyRow(
    scope.data.tenantId,
    scope.data.projectId,
    input,
    updatedBy
  )
  return { data: serializeRecord(scope.data.projectId, row), error: null }
}

export async function retrieveEffectivePolicy(
  organizationId: string,
  projectRef: string
): Promise<ServiceResult<DocsEffectivePolicy>> {
  const scope = await projectScope(organizationId, projectRef)
  if (!scope.data) return scope
  return {
    data: await resolveDocsPolicy(scope.data.tenantId, scope.data.projectId),
    error: null,
  }
}
