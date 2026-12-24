import {
  PROJECTS_MODULE_CATALOG,
  projectsModuleEntitlementKey,
  resolveProjectsModules,
} from '@876/projects/settings-catalog'
import type { ProjectModuleState } from '@876/projects/contracts'
import { getError } from '../../http/errors.js'
import type { ServiceResult } from '../../http/result.js'
import { resolveModuleEntitlements } from '../../platform/module-entitlements.js'
import { resolveTenant } from '../tenants/index.js'
import * as repository from './module-state.repository.js'

/** The stored module rows of a tenant, read once for each request. */
export function listModules(tenantId: string) {
  return repository.list(tenantId)
}

export async function listModuleStates(
  organizationId: string,
  entitledModules?: readonly string[]
): Promise<ServiceResult<ProjectModuleState[]>> {
  const tenant = await resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const entitled =
    entitledModules ?? (await resolveModuleEntitlements(organizationId))
  if (entitled === null)
    return { data: null, error: getError('projects/identity-unavailable') }
  const rows = await repository.list(tenant.id)
  const legacyDocumentationEnabled =
    rows.find((row) => row.module === 'software')?.isEnabled !== false
  return {
    data: PROJECTS_MODULE_CATALOG.map((entry) => {
      const row = rows.find((candidate) => candidate.module === entry.key)
      const isEnabled =
        (row?.isEnabled ?? entry.enabledByDefault) &&
        (entry.key !== 'documentation' || legacyDocumentationEnabled)
      const isEntitled = entitled.includes(
        projectsModuleEntitlementKey(entry.key)
      )
      return {
        object: 'project-module-state',
        module: entry.key,
        isEnabled,
        entitled: isEntitled,
        effective: isEntitled && isEnabled,
        optional: entry.optional,
        updatedBy: row?.updatedBy ?? null,
        updatedAt: row ? Number(row.updatedAt) : null,
      }
    }),
    error: null,
  }
}

export async function effectiveModules(
  organizationId: string,
  entitledModules: readonly string[]
): Promise<ServiceResult<string[]>> {
  const states = await listModuleStates(organizationId, entitledModules)
  if (states.error) return states
  return {
    data: resolveProjectsModules(entitledModules, states.data),
    error: null,
  }
}

export async function updateModuleState(
  organizationId: string,
  module: string,
  isEnabled: boolean,
  updatedBy: string | null
): Promise<ServiceResult<ProjectModuleState>> {
  const entry = PROJECTS_MODULE_CATALOG.find(
    (candidate) => candidate.key === module
  )
  if (!entry) return { data: null, error: getError('projects/unknown-module') }
  if (!entry.optional && !isEnabled)
    return { data: null, error: getError('projects/module-required') }
  const tenant = await resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const row = await repository.update(
    tenant.id,
    module,
    isEnabled,
    updatedBy,
    entry.enabledByDefault
  )
  const entitled = await resolveModuleEntitlements(organizationId)
  if (entitled === null)
    return { data: null, error: getError('projects/identity-unavailable') }
  const isEntitled = entitled.includes(projectsModuleEntitlementKey(module))
  return {
    data: {
      object: 'project-module-state',
      module,
      isEnabled,
      entitled: isEntitled,
      effective: isEntitled && isEnabled,
      optional: entry.optional,
      updatedBy: row?.updatedBy ?? null,
      updatedAt: row ? Number(row.updatedAt) : null,
    },
    error: null,
  }
}
