import { z } from 'zod'
import {
  VIEW_PREFERENCES_KEY,
  findPreferenceDefinition,
  resolvePreference,
  findPreferenceProfile,
  type PreferenceContext,
  type PreferenceDefinition,
  type PreferenceDeleteInput,
  type PreferenceScopeType,
  type PreferenceWriteInput,
  type ResolvedPreference,
} from '@876/projects/preferences'
import { preferenceDefinitionsWithExtensions } from '../../extensions/preference-definitions.js'
import { retrieveByOrganization } from '../tenants/index.js'
import { getError } from '../../http/errors.js'
import { getLogger } from '../../platform/logger.js'
import { bumpGuidanceVersion } from '../guidance/index.js'
import { providers } from '../../providers/index.js'
import * as repository from './preferences.repository.js'

type Definitions = readonly PreferenceDefinition[]

export type PreferenceActor = {
  userId: string | null
  permissions: readonly string[]
  appId: string | null
}

/** Personal rows belong to their user; every other scope needs `settings.edit` (service callers are trusted). */
function mayWrite(
  actor: PreferenceActor,
  scopeType: PreferenceScopeType,
  scopeId: string
) {
  if (scopeType === 'user')
    return actor.userId !== null && actor.userId === scopeId
  return actor.userId === null || actor.permissions.includes('settings.edit')
}

function mayRead(actor: PreferenceActor, userId: string | undefined) {
  return (
    userId === undefined || actor.userId === null || actor.userId === userId
  )
}

async function resolveContext(
  organizationId: string,
  context: PreferenceContext
) {
  const teamIds: string[] = []
  if (context.projectId) {
    const tenant = await retrieveByOrganization(organizationId)
    if (tenant.error) return { error: tenant.error }
    const lead = await repository.leadTeamId(tenant.data.id, context.projectId)
    if (lead) teamIds.push(lead)
  }
  for (const id of context.teamIds ?? []) {
    if (!teamIds.includes(id)) teamIds.push(id)
  }
  return {
    error: null,
    context: {
      organizationId,
      projectId: context.projectId,
      teamIds,
      userId: context.userId,
    },
  }
}

async function loadLocks(
  organizationId: string
): Promise<readonly { key: string; value: unknown }[]> {
  try {
    return await providers.preferencePolicy.locks(organizationId)
  } catch {
    return []
  }
}

export async function list(
  organizationId: string,
  context: PreferenceContext,
  actor: PreferenceActor,
  definitions: Definitions = preferenceDefinitionsWithExtensions
) {
  if (!mayRead(actor, context.userId))
    return getError('projects/preference-forbidden')
  const selected = context.keys
    ? context.keys.map((key) => findPreferenceDefinition(key, definitions))
    : definitions
  if (selected.some((d) => d === undefined))
    return getError('projects/preference-unknown')
  const chosen = selected as Definitions
  const resolved = await resolveContext(organizationId, context)
  if (resolved.error) return resolved.error
  if (chosen.length === 0) return []
  const locks = await loadLocks(organizationId)
  const rows = await repository.listValues(
    organizationId,
    chosen.map((d) => d.key),
    { excludeUserIdsOtherThan: context.userId ?? null }
  )
  return chosen.map((d) => resolvePreference(d, rows, resolved.context, locks))
}

export async function retrieve(
  organizationId: string,
  key: string,
  context: PreferenceContext,
  actor: PreferenceActor,
  definitions: Definitions = preferenceDefinitionsWithExtensions
) {
  const definition = findPreferenceDefinition(key, definitions)
  if (!definition) return getError('projects/preference-unknown')
  if (!mayRead(actor, context.userId))
    return getError('projects/preference-forbidden')
  const resolved = await resolveContext(organizationId, context)
  if (resolved.error) return resolved.error
  const locks = await loadLocks(organizationId)
  const rows = await repository.listValues(organizationId, [key], {
    excludeUserIdsOtherThan: context.userId ?? null,
  })
  return resolvePreference(definition, rows, resolved.context, locks)
}

/** A locked row at a broader scope blocks writes at the narrower scope. */
async function assertNotLocked(
  organizationId: string,
  tenantId: string,
  key: string,
  input: PreferenceWriteInput & { projectId?: string }
) {
  if (input.scopeType === 'organization') return null
  const ancestors: Array<{ scopeType: PreferenceScopeType; scopeId: string }> =
    [{ scopeType: 'organization', scopeId: organizationId }]
  const projectId =
    input.scopeType === 'project' ? input.scopeId : input.projectId
  if (input.scopeType !== 'team' && projectId) {
    const lead = await repository.leadTeamId(tenantId, projectId)
    if (lead) ancestors.push({ scopeType: 'team', scopeId: lead })
  }
  const rows = await repository.listValues(organizationId, [key], {
    excludeUserIdsOtherThan: null,
  })
  const hit = rows.find(
    (row) =>
      row.locked &&
      ancestors.some(
        (a) => a.scopeType === row.scopeType && a.scopeId === row.scopeId
      )
  )
  return hit
    ? getError('projects/preference-locked', {
        params: { lockedBy: hit.scopeType },
        details: { lockedBy: hit.scopeType },
      })
    : null
}

const conflict = (revision: number) =>
  getError('projects/preference-revision-conflict', {
    params: { revision },
    details: { revision },
  })

export async function set(
  organizationId: string,
  key: string,
  input: PreferenceWriteInput & { projectId?: string },
  actor: PreferenceActor,
  definitions: Definitions = preferenceDefinitionsWithExtensions
) {
  const definition = findPreferenceDefinition(key, definitions)
  if (!definition) return getError('projects/preference-unknown')
  if (!definition.scopes.includes(input.scopeType))
    return getError('projects/preference-scope-invalid')
  if (input.scopeType === 'organization' && input.scopeId !== organizationId)
    return getError('projects/preference-scope-invalid')
  const tenant = await retrieveByOrganization(organizationId)
  if (tenant.error) return tenant.error
  if (
    (input.scopeType === 'team' &&
      !(await repository.teamInTenant(tenant.data.id, input.scopeId))) ||
    (input.scopeType === 'project' &&
      !(await repository.projectInTenant(tenant.data.id, input.scopeId)))
  )
    return getError('projects/preference-scope-invalid')
  if (!mayWrite(actor, input.scopeType, input.scopeId))
    return getError('projects/preference-forbidden')
  if (
    input.locked &&
    input.scopeType !== 'organization' &&
    input.scopeType !== 'team'
  )
    return getError('projects/preference-scope-invalid')
  const parsed = definition.schema.safeParse(input.value)
  if (!parsed.success)
    return getError('projects/preference-value-invalid', {
      description: parsed.error.message,
    })
  const locks = await loadLocks(organizationId)
  if (
    locks.some(
      (l) => l.key === key && definition.schema.safeParse(l.value).success
    )
  ) {
    return getError('projects/preference-locked', {
      params: { lockedBy: 'edition' },
      details: { lockedBy: 'edition' },
    })
  }
  const locked = await assertNotLocked(
    organizationId,
    tenant.data.id,
    key,
    input
  )
  if (locked) return locked
  const result = await repository.upsertValue({
    organizationId,
    key,
    scopeType: input.scopeType,
    scopeId: input.scopeId,
    value: parsed.data,
    locked: input.locked ?? false,
    updatedBy: actor.userId,
    expectedRevision: input.expectedRevision,
    actorUserId: actor.userId,
    actorAppId: actor.appId,
  })
  if (result.conflict) return conflict(result.revision)
  if (key !== VIEW_PREFERENCES_KEY) await bumpGuidanceVersion(organizationId)
  return result.value
}

export async function clear(
  organizationId: string,
  key: string,
  input: PreferenceDeleteInput,
  actor: PreferenceActor,
  definitions: Definitions = preferenceDefinitionsWithExtensions
) {
  const definition = findPreferenceDefinition(key, definitions)
  if (!definition) return getError('projects/preference-unknown')
  if (!mayWrite(actor, input.scopeType, input.scopeId))
    return getError('projects/preference-forbidden')
  const locks = await loadLocks(organizationId)
  if (
    locks.some(
      (l) => l.key === key && definition.schema.safeParse(l.value).success
    )
  ) {
    return getError('projects/preference-locked', {
      params: { lockedBy: 'edition' },
      details: { lockedBy: 'edition' },
    })
  }
  const result = await repository.removeValue({
    organizationId,
    key,
    ...input,
    actorUserId: actor.userId,
    actorAppId: actor.appId,
  })
  if (result.conflict) return conflict(result.revision)
  if (result.cleared && key !== VIEW_PREFERENCES_KEY)
    await bumpGuidanceVersion(organizationId)
  return { cleared: result.cleared }
}

function jsonSchemaOf(definition: PreferenceDefinition) {
  try {
    return z.toJSONSchema(definition.schema) as Record<string, unknown>
  } catch {
    return null
  }
}

export function definitions(
  source: Definitions = preferenceDefinitionsWithExtensions
) {
  return source.map((d) => ({
    key: d.key,
    description: d.description,
    scopes: d.scopes,
    group: d.group,
    label: d.label,
    enforced: d.enforced,
    agentVisible: d.agentVisible,
    agentLabel: d.agentLabel ?? null,
    requiresFeature: d.requiresFeature ?? null,
    default: d.default,
    jsonSchema: jsonSchemaOf(d),
  }))
}

/** Agent-visible settings for `projects_context`; never throws, never includes personal rows. */
export async function agentPreferences(
  organizationId: string,
  projectId: string | undefined,
  source: Definitions = preferenceDefinitionsWithExtensions
) {
  try {
    const visible = source.filter((d) => d.agentVisible)
    if (visible.length === 0) return []
    const locks = await loadLocks(organizationId)
    const teamIds: string[] = []
    if (projectId) {
      const tenant = await retrieveByOrganization(organizationId)
      if (tenant.error) return []
      const lead = await repository.leadTeamId(tenant.data.id, projectId)
      if (lead) teamIds.push(lead)
    }
    const rows = await repository.listValues(
      organizationId,
      visible.map((d) => d.key),
      { excludeUserIdsOtherThan: null }
    )
    return visible.map((d) =>
      resolvePreference(d, rows, { organizationId, projectId, teamIds }, locks)
    )
  } catch {
    return []
  }
}

export async function resolveForProject(
  organizationId: string,
  projectId: string | undefined,
  keys: readonly string[],
  source: Definitions = preferenceDefinitionsWithExtensions
): Promise<ResolvedPreference[]> {
  try {
    const selected = keys
      .map((k) => findPreferenceDefinition(k, source))
      .filter((d): d is PreferenceDefinition => d !== undefined)
    if (selected.length === 0) return []
    const locks = await loadLocks(organizationId)
    const tenant = await retrieveByOrganization(organizationId)
    if (tenant.error) return []
    const lead = projectId
      ? await repository.leadTeamId(tenant.data.id, projectId)
      : null
    const teamIds = lead ? [lead] : []
    const rows = await repository.listValues(
      organizationId,
      selected.map((d) => d.key),
      { excludeUserIdsOtherThan: null }
    )
    return selected.map((d) =>
      resolvePreference(d, rows, { organizationId, projectId, teamIds }, locks)
    )
  } catch {
    return []
  }
}

export const serviceActor: PreferenceActor = {
  userId: null,
  permissions: [],
  appId: null,
}

export async function applyProfile(
  organizationId: string,
  profileKey: string,
  definitions: Definitions = preferenceDefinitionsWithExtensions
) {
  const profile = findPreferenceProfile(profileKey)
  if (!profile) {
    return getError('projects/preference-profile-unknown', {
      params: { profile: profileKey },
      details: { profile: profileKey },
    })
  }

  const applied: string[] = []
  const skipped: string[] = []

  for (const [key, value] of Object.entries(profile.values)) {
    const definition = findPreferenceDefinition(key, definitions)
    if (!definition) {
      getLogger('preferences').warn(
        { profile: profileKey, key },
        'Unknown preference key in profile'
      )
      skipped.push(key)
      continue
    }

    const existing = await repository.listValues(organizationId, [key], {
      excludeUserIdsOtherThan: null,
    })
    if (
      existing.some(
        (row) => row.key === key && row.scopeType === 'organization'
      )
    ) {
      skipped.push(key)
      continue
    }

    const result = await set(
      organizationId,
      key,
      {
        scopeType: 'organization',
        scopeId: organizationId,
        value,
        expectedRevision: 0,
      },
      serviceActor,
      definitions
    )

    if (
      typeof result === 'object' &&
      result !== null &&
      'code' in result &&
      result.code === 'projects/preference-revision-conflict'
    ) {
      skipped.push(key)
    } else if (
      typeof result === 'object' &&
      result !== null &&
      'code' in result
    ) {
      getLogger('preferences').warn(
        { organizationId, key, error: result },
        'Failed to set profile preference'
      )
      skipped.push(key)
    } else {
      applied.push(key)
    }
  }

  return { applied, skipped }
}

/**
 * Values another module owns and authorizes itself, such as dashboard layouts.
 * Their keys are not preference definitions, so the preference routes cannot
 * read or write them. Writes keep the same audit trail.
 */
export function listStored(
  organizationId: string,
  key: string,
  options: { excludeUserIdsOtherThan?: string | null } = {}
) {
  return repository.listValues(organizationId, [key], options)
}

type StoredIdentity = {
  organizationId: string
  key: string
  scopeType: 'organization' | 'user'
  scopeId: string
  actorUserId: string | null
}

export async function writeStored(input: StoredIdentity & { value: unknown }) {
  await repository.upsertValue({
    ...input,
    locked: false,
    updatedBy: input.actorUserId,
    actorAppId: null,
  })
}

export async function removeStored(input: StoredIdentity) {
  await repository.removeValue({ ...input, actorAppId: null })
}
