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
  'delegation.autoFallback',
] as const

export type DelegationRules = ModelPolicyRules & {
  maxDepth: number
  autoFallback: 'once' | 'never'
}

const selectorList = z.array(modelSelectorSchema)
const delegationRuleSchema = z.object({
  'delegation.models.allowed': selectorList.default([]),
  'delegation.models.denied': selectorList.default([]),
  'delegation.briefSizeLimits': z
    .array(
      z.object({ selector: modelSelectorSchema, maxSize: briefSizeSchema })
    )
    .default([]),
  'delegation.maxDepth': z.number().int().default(5),
  'delegation.autoFallback': z.enum(['once', 'never']).default('once'),
})

/**
 * The rules in the settings of a successful read. A setting that the API does
 * not define sets no rule. Null when a value has a form this version does not
 * know: such a rule cannot be applied, so the launch must not go on without it.
 */
export function delegationRulesFromPreferences(
  preferences: readonly { key: string; value: unknown }[]
): DelegationRules | null {
  const parsed = delegationRuleSchema.safeParse(
    Object.fromEntries(preferences.map(({ key, value }) => [key, value]))
  )
  if (!parsed.success) return null

  return {
    allowed: parsed.data['delegation.models.allowed'],
    denied: parsed.data['delegation.models.denied'],
    sizeLimits: parsed.data['delegation.briefSizeLimits'],
    maxDepth: parsed.data['delegation.maxDepth'],
    autoFallback: parsed.data['delegation.autoFallback'],
  }
}
