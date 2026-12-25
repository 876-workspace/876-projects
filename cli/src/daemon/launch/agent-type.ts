import {
  AGENT_TYPES,
  agentTypesPreferenceSchema,
  packageInstallSchema,
  resolveAgentType,
  type AgentTypeDefinition,
  type AgentTypeKey,
  type AgentTypesPreference,
  type PackageInstallMode,
} from '@876/projects/agent-types'
import { HARNESS_LAUNCH_PROFILES } from '@876/projects/ai-catalog/seed'
import type { ProjectsClient } from '@876/projects'
import type { HarnessId } from '../../harness.js'

export const AGENT_TYPES_KEY = 'delegation.agentTypes'
export const PACKAGE_INSTALL_KEY = 'delegation.packageInstall'
export const AGENT_TYPE_PREFERENCE_KEYS = [
  AGENT_TYPES_KEY,
  PACKAGE_INSTALL_KEY,
] as const

export type TypePreferences = {
  types: AgentTypesPreference | null
  packageInstall: PackageInstallMode
}

/** The type settings among resolved preferences; malformed values fall back to the defaults. */
export function typePreferences(
  raw: readonly { key: string; value: unknown }[] | undefined
): TypePreferences {
  const value = (key: string) => raw?.find((row) => row.key === key)?.value
  const types = agentTypesPreferenceSchema.safeParse(value(AGENT_TYPES_KEY))
  const install = packageInstallSchema.safeParse(value(PACKAGE_INSTALL_KEY))
  return {
    types: types.success ? types.data : null,
    packageInstall: install.success ? install.data : 'install',
  }
}

type ExecutionType = {
  role?: string | null
  runtimeConfiguration?: { agentType?: { key: string; name: string } } | null
}

/**
 * The definition an Execution launches with: the type stored when it was
 * created, with the current settings for that type. A custom type removed
 * since keeps its stored name on its base's definition.
 */
export function launchAgentType(
  execution: ExecutionType,
  types?: AgentTypesPreference | null
): AgentTypeDefinition {
  const stored = execution.runtimeConfiguration?.agentType
  const resolved = resolveAgentType(
    stored?.key ?? execution.role ?? 'implementer',
    types
  )
  if ('type' in resolved) return resolved.type
  const base = resolveAgentType(execution.role ?? 'implementer', types)
  const type = 'type' in base ? base.type : AGENT_TYPES.implementer
  return stored ? { ...type, key: stored.key, name: stored.name } : type
}

/** The definition of a built-in type key, for launches that have no Execution yet. */
export function builtInAgentType(key: AgentTypeKey): AgentTypeDefinition {
  return AGENT_TYPES[key]
}

/**
 * Whether a type that does not edit files starts in the tool's read-only
 * mode, or only its instructions guard it (said in one line at launch).
 */
export function readOnlyLaunch(
  type: AgentTypeDefinition,
  harness: HarnessId
): { readOnly: boolean; warning?: string } {
  if (type.edits !== 'none') return { readOnly: false }
  if (HARNESS_LAUNCH_PROFILES[harness].readOnlyFlags.length)
    return { readOnly: true }
  return {
    readOnly: false,
    warning: `${harness} has no read-only mode, so only the instructions keep this ${type.name} from changing files.`,
  }
}

/**
 * The type a launch asks for, checked before anything is created: a key,
 * `writer`, or a custom type of the organization. Without a name the API
 * picks by the Brief's kind; every such type runs under its caller.
 */
export async function requestedAgentType(
  projects: Pick<ProjectsClient, 'preferences'>,
  organizationId: string,
  name: string | undefined
): Promise<
  | { ok: true; type: AgentTypeDefinition; named: boolean }
  | { ok: false; error: string }
> {
  if (!name) return { ok: true, type: AGENT_TYPES.implementer, named: false }
  const builtIn = resolveAgentType(name)
  let types: AgentTypesPreference | null = null
  let read = false
  try {
    const result = await projects.preferences.list(
      organizationId,
      { keys: [AGENT_TYPES_KEY] },
      { signal: AbortSignal.timeout(4000) }
    )
    if (!result.error) {
      read = true
      types = typePreferences(result.data).types
    }
  } catch {
    // Unreadable settings leave the built-in types; the API checks again.
  }
  const resolved = resolveAgentType(name, types)
  if ('type' in resolved) return { ok: true, type: resolved.type, named: true }
  // Settings that could not be read may hold the custom type: the API decides.
  if (!read && !('type' in builtIn))
    return { ok: true, type: AGENT_TYPES.implementer, named: true }
  return { ok: false, error: resolved.error }
}

export const MAX_QUEUED_LAUNCHES_KEY = 'delegation.maxQueuedLaunches'
const DEFAULT_MAX_QUEUED_LAUNCHES = 5

/** The settings the launch check reads; unreadable settings give the defaults. */
export async function launchCheckSettings(
  projects: Pick<ProjectsClient, 'preferences'>,
  organizationId: string
): Promise<{ packageInstall: PackageInstallMode; maxQueuedLaunches: number }> {
  try {
    const result = await projects.preferences.list(
      organizationId,
      { keys: [PACKAGE_INSTALL_KEY, MAX_QUEUED_LAUNCHES_KEY] },
      { signal: AbortSignal.timeout(4000) }
    )
    if (result.error) throw new Error(result.error.message)
    const limit = result.data.find(
      (row) => row.key === MAX_QUEUED_LAUNCHES_KEY
    )?.value
    return {
      packageInstall: typePreferences(result.data).packageInstall,
      maxQueuedLaunches:
        typeof limit === 'number' &&
        Number.isInteger(limit) &&
        limit >= 0 &&
        limit <= 50
          ? limit
          : DEFAULT_MAX_QUEUED_LAUNCHES,
    }
  } catch {
    return {
      packageInstall: 'install',
      maxQueuedLaunches: DEFAULT_MAX_QUEUED_LAUNCHES,
    }
  }
}
