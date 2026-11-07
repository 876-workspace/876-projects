import {
  preferenceDefinitions,
  findPreferenceDefinition,
  resolvePreference,
  type PreferenceContext,
  type PreferenceDefinition,
  type PreferenceDeleteInput,
  type PreferenceWriteInput,
} from '@876/projects/preferences'
import { resolveEnabledTenant } from '../delivery/index.js'
import { getError } from '../../http/errors.js'
import * as repository from './preferences.repository.js'

type Definitions = readonly PreferenceDefinition[]

async function resolveContext(
  organizationId: string,
  context: PreferenceContext
) {
  const teamIds: string[] = []
  if (context.projectId) {
    const tenant = await resolveEnabledTenant(organizationId)
    if (tenant.error) return { error: tenant.error }
    const lead = await repository.leadTeamId(tenant.data.id, context.projectId)
    if (lead) teamIds.push(lead)
  }
  for (const id of context.teamIds ?? []) {
    if (!teamIds.includes(id)) teamIds.push(id)
  }
  return {
    error: null,
    context: { organizationId, projectId: context.projectId, teamIds },
  }
}

export async function list(
  organizationId: string,
  context: PreferenceContext,
  definitions: Definitions = preferenceDefinitions
) {
  const resolved = await resolveContext(organizationId, context)
  if (resolved.error) return resolved.error
  if (definitions.length === 0) return []
  const rows = await repository.listValues(
    organizationId,
    definitions.map((d) => d.key)
  )
  return definitions.map((d) => resolvePreference(d, rows, resolved.context))
}

export async function retrieve(
  organizationId: string,
  key: string,
  context: PreferenceContext,
  definitions: Definitions = preferenceDefinitions
) {
  const definition = findPreferenceDefinition(key, definitions)
  if (!definition) return getError('projects/preference-unknown')
  const resolved = await resolveContext(organizationId, context)
  if (resolved.error) return resolved.error
  const rows = await repository.listValues(organizationId, [key])
  return resolvePreference(definition, rows, resolved.context)
}

export async function set(
  organizationId: string,
  key: string,
  input: PreferenceWriteInput,
  actorId: string | null,
  definitions: Definitions = preferenceDefinitions
) {
  const definition = findPreferenceDefinition(key, definitions)
  if (!definition) return getError('projects/preference-unknown')
  if (!definition.scopes.includes(input.scopeType))
    return getError('projects/preference-scope-invalid')
  if (input.scopeType === 'organization' && input.scopeId !== organizationId)
    return getError('projects/preference-scope-invalid')
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return tenant.error
  if (
    (input.scopeType === 'team' &&
      !(await repository.teamInTenant(tenant.data.id, input.scopeId))) ||
    (input.scopeType === 'project' &&
      !(await repository.projectInTenant(tenant.data.id, input.scopeId)))
  )
    return getError('projects/preference-scope-invalid')
  const parsed = definition.schema.safeParse(input.value)
  if (!parsed.success)
    return getError('projects/preference-value-invalid', {
      description: parsed.error.message,
    })
  return repository.upsertValue({
    organizationId,
    key,
    scopeType: input.scopeType,
    scopeId: input.scopeId,
    value: parsed.data,
    locked: input.locked ?? false,
    updatedBy: actorId,
  })
}

export async function clear(
  organizationId: string,
  key: string,
  input: PreferenceDeleteInput,
  definitions: Definitions = preferenceDefinitions
) {
  if (!findPreferenceDefinition(key, definitions))
    return getError('projects/preference-unknown')
  return {
    cleared: await repository.removeValue({ organizationId, key, ...input }),
  }
}
