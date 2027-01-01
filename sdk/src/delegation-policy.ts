import { z } from 'zod'
import {
  briefSizeSchema,
  formatModelSelector,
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

const EFFORT_SUFFIX = /-(minimal|low|medium|high|xhigh|max)$/

/** A model's name without an effort suffix (`-high`), which is not part of it. */
export function modelNameWithoutEffort(model: string): string {
  return model.replace(EFFORT_SUFFIX, '')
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
  | { ok: false; code: 'family-unknown'; rule: ModelSelector }

function harnessFits(selector: ModelSelector, id: ModelIdentity): boolean {
  if (!selector.harness) return true
  if (id.harnessKey === null) return false
  return (
    harnessCatalogKey(selector.harness) === harnessCatalogKey(id.harnessKey)
  )
}

function modelFits(selector: ModelSelector, id: ModelIdentity): boolean {
  if (!selector.model) return true
  return selector.model === id.modelKey || selector.model === id.rawModel
}

/** A rule that names this model, apart from any family it also names. */
function namesThisModel(selector: ModelSelector, id: ModelIdentity): boolean {
  return (
    Boolean(selector.model) &&
    harnessFits(selector, id) &&
    modelFits(selector, id)
  )
}

/**
 * A family rule whose harness and model fit, while the family's name is not
 * known. A known family, including one the catalog says is absent, is not this:
 * the caller only leaves `modelFamily` empty when it has no name to give.
 */
function familyUnresolved(selector: ModelSelector, id: ModelIdentity): boolean {
  return (
    Boolean(selector.family) &&
    !id.modelFamily &&
    harnessFits(selector, id) &&
    modelFits(selector, id)
  )
}

/** The identity as given and, where a name has an effort suffix, without it. */
function namesOf(id: ModelIdentity): ModelIdentity[] {
  const modelKey = id.modelKey && modelNameWithoutEffort(id.modelKey)
  const rawModel = id.rawModel && modelNameWithoutEffort(id.rawModel)
  return modelKey === id.modelKey && rawModel === id.rawModel
    ? [id]
    : [id, { ...id, modelKey, rawModel }]
}

/**
 * The size limits for these names. The first limit that matches decides. A
 * limit before it whose family is not known refuses only when it would give
 * another answer.
 */
function checkSize(
  names: readonly ModelIdentity[],
  limits: ModelPolicyRules['sizeLimits'],
  briefSize: BriefSize,
  holdUnknownFamily: boolean
): PolicyVerdict {
  const tooLarge = (maxSize: BriefSize) =>
    SIZE_RANK[briefSize] > SIZE_RANK[maxSize]
  const possible: ModelPolicyRules['sizeLimits'][number][] = []
  let decided: ModelPolicyRules['sizeLimits'][number] | undefined
  for (const limit of limits) {
    if (names.some((name) => selectorMatches(limit.selector, name))) {
      decided = limit
      break
    }
    if (
      holdUnknownFamily &&
      names.some((name) => familyUnresolved(limit.selector, name))
    )
      possible.push(limit)
  }
  const refused = decided ? tooLarge(decided.maxSize) : false
  const open = possible.find((limit) => tooLarge(limit.maxSize) !== refused)
  if (open) return { ok: false, code: 'family-unknown', rule: open.selector }
  return decided && refused
    ? { ok: false, code: 'brief-too-large', maxSize: decided.maxSize }
    : { ok: true }
}

export function rulesMentionFamily(rules: ModelPolicyRules): boolean {
  return [
    ...rules.allowed,
    ...rules.denied,
    ...rules.sizeLimits.map((limit) => limit.selector),
  ].some((selector) => selector.family)
}

/**
 * Words for a `family-unknown` verdict. A catalog that knows the model and
 * gives it no family names the rule. A lookup that did not answer is temporary.
 */
export function describeFamilyUnknown(input: {
  model: string
  rule: ModelSelector
  reason: 'no-family' | 'lookup-failed'
}): string {
  const rule = formatModelSelector(input.rule)
  if (input.reason === 'no-family') {
    return `The catalog has no family for ${input.model}, so the rule ${rule} cannot be applied. The launch was refused.`
  }
  return `The model family of ${input.model} could not be read, so no worker was started. The rule ${rule} was not checked. Try again in a moment.`
}

export function checkModelPolicy(
  id: ModelIdentity,
  rules: ModelPolicyRules,
  briefSize: BriefSize | null
): PolicyVerdict {
  // A rule that names the model itself, and matches, decides before a family
  // that cannot be named. selectorMatches already requires a known family.
  // A deny of a model also holds for its name with an effort suffix.
  const names = namesOf(id)
  if (
    rules.denied.some((selector) =>
      names.some((name) => selectorMatches(selector, name))
    )
  )
    return { ok: false, code: 'model-denied' }
  // An allow entry that names this model is a yes even when its family is not
  // known. An entry that also names a family still needs that family.
  const exactAllow = rules.allowed.some(
    (selector) =>
      namesThisModel(selector, id) &&
      (!selector.family || selectorMatches(selector, id))
  )
  if (!exactAllow) {
    const pending = rules.denied.find((selector) =>
      names.some((name) => familyUnresolved(selector, name))
    )
    if (pending) return { ok: false, code: 'family-unknown', rule: pending }
  }
  if (
    rules.allowed.length &&
    !exactAllow &&
    !rules.allowed.some((selector) => selectorMatches(selector, id))
  ) {
    const pending = rules.allowed.find((selector) =>
      familyUnresolved(selector, id)
    )
    return pending
      ? { ok: false, code: 'family-unknown', rule: pending }
      : { ok: false, code: 'model-not-allowed' }
  }
  if (!briefSize) return { ok: true }
  // A tool's own default names no model, so there is no family to look up: only
  // a limit that matches as it is can refuse such a launch.
  const holdUnknown = !exactAllow && Boolean(id.modelKey || id.rawModel)
  const given = checkSize([id], rules.sizeLimits, briefSize, holdUnknown)
  // A limit that names the model as it is has the last word. Otherwise the name
  // without the suffix is checked too, which can only add a refusal.
  const namedAsGiven = rules.sizeLimits.some(
    ({ selector }) => selector.model && selectorMatches(selector, id)
  )
  if (!given.ok || names.length === 1 || namedAsGiven) return given
  return checkSize(names, rules.sizeLimits, briefSize, holdUnknown)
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
