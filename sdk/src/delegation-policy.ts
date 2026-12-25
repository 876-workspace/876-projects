import { z } from 'zod'
import {
  briefSizeSchema,
  modelSelectorSchema,
  type BriefSize,
  type ModelSelector,
} from './preferences/catalog.js'
import { harnessCatalogKey } from './ai-catalog/seed/harnesses/harness-names.js'

export type ModelIdentity = {
  harnessKey: string | null
  modelKey: string | null
  rawModel: string | null
  modelFamily: string | null
}

export function selectorMatches(
  selector: ModelSelector,
  id: ModelIdentity
): boolean {
  // A rule may name a tool by its launch name or its catalog key.
  if (
    selector.harness &&
    (id.harnessKey === null ||
      harnessCatalogKey(selector.harness) !== harnessCatalogKey(id.harnessKey))
  )
    return false
  if (
    selector.model &&
    selector.model !== id.modelKey &&
    selector.model !== id.rawModel
  )
    return false
  if (selector.family) {
    const fam = id.modelFamily
    if (!fam) return false
    if (
      selector.family.endsWith('*')
        ? !fam.startsWith(selector.family.slice(0, -1))
        : selector.family !== fam
    )
      return false
  }
  return true
}

const SIZE_RANK: Record<BriefSize, number> = { small: 0, medium: 1, large: 2 }

export type ModelPolicyRules = {
  allowed: readonly ModelSelector[]
  denied: readonly ModelSelector[]
  sizeLimits: readonly { selector: ModelSelector; maxSize: BriefSize }[]
}

export type PolicyVerdict =
  | { ok: true }
  | { ok: false; code: 'model-denied' | 'model-not-allowed' }
  | { ok: false; code: 'brief-too-large'; maxSize: BriefSize }

export function checkModelPolicy(
  id: ModelIdentity,
  rules: ModelPolicyRules,
  briefSize: BriefSize | null
): PolicyVerdict {
  if (rules.denied.some((s) => selectorMatches(s, id)))
    return { ok: false, code: 'model-denied' }
  if (
    rules.allowed.length &&
    !rules.allowed.some((s) => selectorMatches(s, id))
  )
    return { ok: false, code: 'model-not-allowed' }
  if (briefSize) {
    const limit = rules.sizeLimits.find((l) => selectorMatches(l.selector, id))
    if (limit && SIZE_RANK[briefSize] > SIZE_RANK[limit.maxSize])
      return { ok: false, code: 'brief-too-large', maxSize: limit.maxSize }
  }
  return { ok: true }
}

export const DELEGATION_RULE_KEYS = [
  'delegation.models.allowed',
  'delegation.models.denied',
  'delegation.briefSizeLimits',
  'delegation.maxDepth',
  'delegation.maxConcurrentWorkers',
  'delegation.maxQueuedLaunches',
  'delegation.autoFallback',
] as const

export type DelegationRules = ModelPolicyRules & {
  maxDepth: number
  maxConcurrentWorkers: number
  /** Launches of one orchestrator that may wait to start. */
  maxQueuedLaunches: number
  autoFallback: 'once' | 'never'
}

export const EMPTY_DELEGATION_RULES: DelegationRules = {
  allowed: [],
  denied: [],
  sizeLimits: [],
  maxDepth: 5,
  maxConcurrentWorkers: 20,
  maxQueuedLaunches: 5,
  autoFallback: 'once',
}

const selectorList = z.array(modelSelectorSchema)
const sizeLimitList = z.array(
  z.object({ selector: modelSelectorSchema, maxSize: briefSizeSchema })
)

/** Reads resolved preference values; a missing or malformed value is ignored. */
export function delegationRulesFromPreferences(
  preferences: readonly { key: string; value: unknown }[]
): DelegationRules {
  const value = (key: string) => preferences.find((p) => p.key === key)?.value
  const allowed = selectorList.safeParse(value('delegation.models.allowed'))
  const denied = selectorList.safeParse(value('delegation.models.denied'))
  const sizeLimits = sizeLimitList.safeParse(
    value('delegation.briefSizeLimits')
  )
  const maxDepth = z.number().int().safeParse(value('delegation.maxDepth'))
  const maxWorkers = z
    .number()
    .int()
    .safeParse(value('delegation.maxConcurrentWorkers'))
  const maxQueued = z
    .number()
    .int()
    .safeParse(value('delegation.maxQueuedLaunches'))
  return {
    allowed: allowed.success ? allowed.data : [],
    denied: denied.success ? denied.data : [],
    sizeLimits: sizeLimits.success ? sizeLimits.data : [],
    maxDepth: maxDepth.success
      ? maxDepth.data
      : EMPTY_DELEGATION_RULES.maxDepth,
    maxConcurrentWorkers: maxWorkers.success
      ? maxWorkers.data
      : EMPTY_DELEGATION_RULES.maxConcurrentWorkers,
    maxQueuedLaunches: maxQueued.success
      ? maxQueued.data
      : EMPTY_DELEGATION_RULES.maxQueuedLaunches,
    autoFallback:
      value('delegation.autoFallback') === 'never' ? 'never' : 'once',
  }
}
