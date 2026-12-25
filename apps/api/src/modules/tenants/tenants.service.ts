import type { PreferenceProfileKey } from '@876/projects/preferences'
import { randomBytes } from 'node:crypto'
import { getError, type ProjectsError } from '../../http/errors.js'
import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import { providers } from '../../providers/index.js'
import {
  invalidateRequestMemo,
  memoizeRequest,
} from '../../platform/request-memo.js'
import { getLogger } from '../../platform/logger.js'
import { getWorkStructurePreset } from '../work-structure/presets.js'
import * as repository from './tenants.repository.js'
import { readIdentity } from './workspace-identity.repository.js'
import type { TenantRow } from './tenants.serializers.js'
import { serializeTenant } from './tenants.serializers.js'
import type { TenantSerialized } from './tenants.schemas.js'

export type ServiceResult<T> =
  { data: T; error: null } | { data: null; error: ProjectsError }

/**
 * Resolves an organization's tenant row for another module.
 *
 * Sibling modules scope every query by `tenantId`, so they need the row rather
 * than the serialized resource. This is the tenants module's public way to hand
 * it over: a module owns its own tables, so nothing outside this directory may
 * reach for `tenants.repository`.
 */
export async function resolveTenant(
  organizationId: string
): Promise<TenantRow | null> {
  return memoizeRequest(`tenant:${organizationId}`, () =>
    repository.retrieveByOrganization(organizationId)
  )
}

/** The organization's saved Projects name and icon; the caller checks who may read it. */
export function readWorkspaceIdentity(organizationId: string) {
  return readIdentity(organizationId)
}

export async function resolveTenantBySlug(
  organizationSlug: string
): Promise<TenantRow | null> {
  return repository.retrieveBySlug(organizationSlug)
}

export async function resolveOrganizationSlug(
  organizationId: string
): Promise<string | null> {
  return repository.retrieveSlugByOrganization(organizationId)
}

/**
 * Reverse lookup for server-driven flows (such as signed webhook
 * processing) that hold a tenant row but need the owning organization.
 * Sibling modules must use this rather than reaching for
 * `tenants.repository` directly.
 */
export async function resolveOrganizationId(
  tenantId: string
): Promise<string | null> {
  const row = await repository.retrieveById(tenantId)
  return row?.organizationId ?? null
}

/**
 * Generates and stores a per-tenant opaque account reference salt on first use.
 * Uses an atomic conditional update so concurrent machine enrollments share one salt.
 */
export async function ensureAccountRefSalt(tenantId: string): Promise<string> {
  const candidate = randomBytes(32).toString('base64url')
  invalidateRequestMemo()
  return repository.ensureAccountRefSalt(
    tenantId,
    candidate,
    toDbUnixSeconds(nowUnixSeconds())
  )
}

export async function setPresetKey(
  tenantId: string,
  presetKey: string
): Promise<void> {
  invalidateRequestMemo()
  await repository.updatePresetKey(
    tenantId,
    presetKey,
    toDbUnixSeconds(nowUnixSeconds())
  )
}

export async function retrieveByOrganization(
  organizationId: string
): Promise<ServiceResult<TenantSerialized>> {
  const row = await repository.retrieveByOrganization(organizationId)
  if (!row) {
    return {
      data: null,
      error: getError('projects/tenant-not-found'),
    }
  }

  return {
    data: serializeTenant(row),
    error: null,
  }
}

export type EnsureResult =
  | { data: TenantSerialized; isNew: boolean; error: null }
  | { data: null; isNew: false; error: ProjectsError }

async function completeOnboarding(tenant: TenantRow): Promise<TenantRow> {
  // Seed missing defaults without replacing operator edits, including tenants
  // originally created by a bare ensure or by a concurrent request.
  // Loaded on demand: the work structure and preference services pull in most
  // of the API, and tenant lookups run on every authenticated request.
  const { seedPreset: seedWorkStructurePreset } = await import(
    '../work-structure/work-structure.service.js'
  )
  await seedWorkStructurePreset(
    tenant.id,
    tenant.presetKey ?? 'software-development'
  )
  return repository.ensureTriageProject(
    tenant.id,
    toDbUnixSeconds(nowUnixSeconds())
  )
}

/**
 * Creates or returns an organization's tenant.
 *
 * The mandatory tenant row is the only record a bare ensure creates. The
 * Triage project and work-structure preset are onboarding defaults: they are
 * created only when `options.onboarding` is requested, and re-requesting them
 * for an existing tenant upserts without clobbering edits.
 */
export async function ensure(
  organizationId: string,
  options: {
    onboarding?: boolean
    preferenceProfile?: PreferenceProfileKey
  } = {}
): Promise<EnsureResult> {
  invalidateRequestMemo()
  const existing = await repository.retrieveByOrganization(organizationId)
  if (existing) {
    let ready = existing
    if (options.onboarding) {
      // Tenants provisioned before the work-structure migration have no
      // WorkflowState/WorkItemType rows yet, and `presetKey` defaults to
      // `software-development` at the column level even for those — it is not
      // a reliable "already seeded" flag. `seedMissing` upserts (never
      // clobbers an edit), so re-running it is a cheap, idempotent backfill.
      ready = await completeOnboarding(existing)
    }
    return {
      data: serializeTenant(ready),
      isNew: false,
      error: null,
    }
  }

  const now = toDbUnixSeconds(nowUnixSeconds())
  const tenantId = generateId('tenant')

  try {
    let created: TenantRow
    if (options.onboarding) {
      const triageProjectId = generateId('project')
      const preset = getWorkStructurePreset('software-development')
      if (!preset)
        throw new Error('The default work structure preset is missing.')
      created = await repository.createWithTriageProject({
        tenantId,
        organizationId,
        triageProjectId,
        triageProjectKey: 'TRI',
        triageProjectSlug: 'triage',
        now,
        preset,
      })
    } else {
      created = await repository.createTenant({
        tenantId,
        organizationId,
        now,
      })
    }

    try {
      const profile =
        options.preferenceProfile ?? await providers.preferencePolicy.profileFor(organizationId)
      const { applyProfile } = await import(
        '../preferences/preferences.service.js'
      )
      await applyProfile(organizationId, profile)
    } catch (error) {
      getLogger('tenants').warn(
        { error, organizationId },
        'Failed to apply preference profile for tenant'
      )
    }

    return {
      data: serializeTenant(created),
      isNew: true,
      error: null,
    }
  } catch (error) {
    // Handle concurrent execution race: if another request created the tenant, return existing
    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      (error as { code: string }).code === 'P2002'
    ) {
      const winner = await repository.retrieveByOrganization(organizationId)
      if (winner) {
        const ready = options.onboarding
          ? await completeOnboarding(winner)
          : winner
        return {
          data: serializeTenant(ready),
          isNew: false,
          error: null,
        }
      }
    }
    throw error
  }
}
