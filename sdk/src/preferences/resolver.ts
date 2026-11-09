import {
  PREFERENCE_SCOPE_RANK,
  type PreferenceScopeType,
  type PreferenceValue,
  type ResolvedPreference,
} from '../types/preferences.js'
import type { PreferenceDefinition } from './definitions.js'

export interface PreferenceResolveContext {
  organizationId: string
  projectId?: string | undefined
  /** Ordered by precedence: the project's lead team first. */
  teamIds?: readonly string[] | undefined
  /** Personal values apply only to this user. */
  userId?: string | undefined
}

type Override = Pick<
  PreferenceValue,
  'key' | 'scopeType' | 'scopeId' | 'value' | 'locked' | 'revision'
>

/**
 * Pure effective-value computation: user > project > team > organization > default.
 * A locked value at a broader scope wins over any narrower value; when several
 * broader values are locked the broadest (organization over team) wins.
 * Rows that do not apply to the context are ignored.
 */
export function resolvePreference(
  definition: PreferenceDefinition,
  overrides: readonly Override[],
  context: PreferenceResolveContext,
  editionLocks: readonly { key: string; value: unknown }[] = []
): ResolvedPreference {
  const lock = editionLocks.find(
    (l) =>
      l.key === definition.key && definition.schema.safeParse(l.value).success
  )
  if (lock) {
    return {
      key: definition.key,
      value: lock.value,
      source: 'edition',
      sourceScopeId: null,
      lockedBy: 'edition',
      revision: null,
      enforced: definition.enforced,
    }
  }
  const teamIds = context.teamIds ?? []
  const applicable: Override[] = []
  for (const row of overrides) {
    if (row.key !== definition.key) continue
    if (!definition.scopes.includes(row.scopeType)) continue
    // A stored value that no longer matches its definition is ignored.
    if (!definition.schema.safeParse(row.value).success) continue
    if (row.scopeType === 'organization') {
      if (row.scopeId !== context.organizationId) continue
    } else if (row.scopeType === 'team') {
      if (!teamIds.includes(row.scopeId)) continue
    } else if (row.scopeType === 'user') {
      if (!context.userId || row.scopeId !== context.userId) continue
    } else if (!context.projectId || row.scopeId !== context.projectId) {
      continue
    }
    applicable.push(row)
  }
  const teamOrder = (row: Override) => teamIds.indexOf(row.scopeId)
  // Broadest first; within the team scope, earlier teams first.
  const broadToNarrow = [...applicable].sort(
    (a, b) =>
      PREFERENCE_SCOPE_RANK[a.scopeType] - PREFERENCE_SCOPE_RANK[b.scopeType] ||
      (a.scopeType === 'team' ? teamOrder(a) - teamOrder(b) : 0)
  )
  const locked = broadToNarrow.find((row) => row.locked)
  const narrowest = (() => {
    // Narrowest scope wins; within the team scope the first team wins.
    const top = broadToNarrow[broadToNarrow.length - 1]
    if (!top) return undefined
    if (top.scopeType !== 'team') return top
    return broadToNarrow.find((row) => row.scopeType === 'team')
  })()
  const winner = locked ?? narrowest
  if (!winner) {
    return {
      key: definition.key,
      value: definition.default,
      source: 'default',
      sourceScopeId: null,
      lockedBy: null,
      revision: null,
      enforced: definition.enforced,
    }
  }
  const overrodeNarrower =
    locked !== undefined &&
    broadToNarrow.some(
      (row) =>
        row !== locked &&
        PREFERENCE_SCOPE_RANK[row.scopeType] >=
          PREFERENCE_SCOPE_RANK[locked.scopeType]
    )
  return {
    key: definition.key,
    value: winner.value,
    source: winner.scopeType satisfies PreferenceScopeType,
    sourceScopeId: winner.scopeId,
    lockedBy: overrodeNarrower ? winner.scopeType : null,
    revision: winner.revision,
    enforced: definition.enforced,
  }
}

export function resolvePreferences(
  definitions: readonly PreferenceDefinition[],
  overrides: readonly Override[],
  context: PreferenceResolveContext,
  editionLocks: readonly { key: string; value: unknown }[] = []
): ResolvedPreference[] {
  return definitions.map((definition) =>
    resolvePreference(definition, overrides, context, editionLocks)
  )
}
