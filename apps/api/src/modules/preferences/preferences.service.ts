import { z } from 'zod'
import {
  VIEW_PREFERENCES_KEY,
  findPreferenceDefinition,
  resolvePreference,
  findPreferenceProfile,
  type PreferenceContext,
  type PreferenceDefinition,
  type PreferenceDeleteInput,
  type PreferenceList,
  type PreferenceScopeType,
  type PreferenceWriteInput,
  type ResolvedPreference,
} from '@876/projects/preferences'
import { preferenceDefinitionsWithExtensions } from '../../extensions/preference-definitions.js'
import { retrieveByOrganization } from '../tenants/index.js'
import { getError } from '../../http/errors.js'
import type { ServiceResult } from '../../http/result.js'
import { getLogger } from '../../platform/logger.js'
import { bumpGuidanceVersion } from '../guidance/index.js'
import { providers } from '../../providers/index.js'
import * as repository from './preferences.repository.js'

type Definitions = readonly PreferenceDefinition[]

const log = getLogger('preferences')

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

/** A failed read is an answer of its own, never an empty list. Values stay out of the log. */
function unreadable(
  organizationId: string,
  keys: readonly string[],
  error: unknown
) {
  log.warn(
    {
      organizationId,
      keys,
      errorName: error instanceof Error ? error.name : typeof error,
    },
    'settings_read_failed'
  )
  return {
    data: null,
    error: getError('projects/preferences-unavailable'),
  }
}

async function loadLocks(
  organizationId: string,
  key: string
): Promise<ServiceResult<readonly { key: string; value: unknown }[]>> {
  try {
    return {
      data: await providers.preferencePolicy.locks(organizationId),
      error: null,
    }
  } catch (error) {
    return unreadable(organizationId, [key], error)
  }
}

/** The effective values of these settings, with the locks of the edition. */
async function resolveValues(
  organizationId: string,
  chosen: Definitions,
  context: PreferenceContext
): Promise<ServiceResult<ResolvedPreference[]>> {
  if (chosen.length === 0) return { data: [], error: null }
  const keys = chosen.map((d) => d.key)
  try {
    const resolved = await resolveContext(organizationId, context)
    if (resolved.error) return { data: null, error: resolved.error }

    const locks = await providers.preferencePolicy.locks(organizationId)
    const rows = await repository.listValues(organizationId, keys, {
      excludeUserIdsOtherThan: context.userId ?? null,
    })
    return {
      data: chosen.map((d) =>
        resolvePreference(d, rows, resolved.context, locks)
      ),
      error: null,
    }
  } catch (error) {
    return unreadable(organizationId, keys, error)
  }
}

/** The settings asked for. Keys without a definition are named, not refused. */
export async function list(
  organizationId: string,
  context: PreferenceContext,
  actor: PreferenceActor,
  definitions: Definitions = preferenceDefinitionsWithExtensions
): Promise<ServiceResult<PreferenceList>> {
  if (!mayRead(actor, context.userId))
    return { data: null, error: getError('projects/preference-forbidden') }
  const known = new Map(definitions.map((d) => [d.key, d]))
  const keys = context.keys ?? [...known.keys()]
  const resolved = await resolveValues(
    organizationId,
    keys.flatMap((key) => known.get(key) ?? []),
    context
  )
  if (resolved.error) return resolved

  return {
    data: {
      preferences: resolved.data,
      unknownKeys: keys.filter((key) => !known.has(key)),
    },
    error: null,
  }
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
  const resolved = await resolveValues(organizationId, [definition], context)
  return resolved.error ?? resolved.data[0]!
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
  const locks = await loadLocks(organizationId, key)
  if (locks.error) return locks.error
  if (
    locks.data.some(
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
  const locks = await loadLocks(organizationId, key)
  if (locks.error) return locks.error
  if (
    locks.data.some(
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

/** Agent-visible settings for `projects_context`; never includes personal rows. */
export function agentPreferences(
  organizationId: string,
  projectId: string | undefined,
  source: Definitions = preferenceDefinitionsWithExtensions
) {
  return resolveValues(
    organizationId,
    source.filter((d) => d.agentVisible),
    { projectId }
  )
}

/**
 * Settings for the server's own use. The caller decides what a failed read
 * means: whoever enforces a rule refuses, whoever only shows a value may keep
 * its default.
 */
export function resolveForProject(
  organizationId: string,
  projectId: string | undefined,
  keys: readonly string[],
  source: Definitions = preferenceDefinitionsWithExtensions
) {
  return resolveValues(
    organizationId,
    keys.flatMap((key) => findPreferenceDefinition(key, source) ?? []),
    { projectId }
  )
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
      log.warn(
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
      log.warn(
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
