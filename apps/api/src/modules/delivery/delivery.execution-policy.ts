// Pure evaluation of a project's execution rules. A rule says which providers,
// data treatments, harness families and reviewers may work on which paths or
// data levels. Rules apply in order and every matching rule applies, so the
// strictest requirement wins. Nothing here reads a database.
import { harnessCatalogKey } from '@876/projects/ai-catalog/seed'
import type {
  DataLevel,
  ExecutionPolicyReviewer,
  ExecutionPolicyViolation,
  ExecutionRule,
} from '@876/projects/contracts'
import {
  normalizeScopePath,
  scopePathsOverlap,
} from './delivery.scope-overlap.js'
import { findModelFamilyAncestors } from '../ai-catalog/index.js'

/** What the work touches: Brief scope globs before a delegation, changed paths after. */
export type ExecutionWork = {
  /** Path globs the Brief is scoped to. A rule applies when its globs may cover the same files. */
  scopePaths?: readonly string[]
  /** Concrete paths a worker changed. */
  changedPaths?: readonly string[]
  dataLevel: DataLevel | null
  labels: readonly string[]
  issueType: string | null
}

export type DataTreatment = {
  /** `null` means the provider's behaviour is not known. */
  trainsOnInputs: boolean | null
  zeroRetention: boolean | null
}

/** The worker route a rule is checked against. */
export type ExecutionSubject = {
  /** Every provider the inputs pass through: model developer, serving provider, gateway, account. */
  providers: readonly string[]
  harness: string | null
  /** `deferred` when the Account is not chosen yet; treatment requirements wait for it. */
  treatment: DataTreatment | 'deferred'
}

export type ExecutionEvaluation = {
  /** Zero-based positions of the rules that matched. */
  matched: number[]
  violations: ExecutionPolicyViolation[]
  reviewers: ExecutionPolicyReviewer[]
}

const lower = (value: string) => value.trim().toLowerCase()

const GLOB_CHARS = /[*?]/

function globToRegExp(glob: string): RegExp {
  let source = ''
  for (let index = 0; index < glob.length; index += 1) {
    const char = glob[index]!
    if (char === '*') {
      if (glob[index + 1] === '*') {
        index += 1
        if (glob[index + 1] === '/') {
          index += 1
          source += '(?:.*/)?'
        } else source += '.*'
      } else source += '[^/]*'
    } else if (char === '?') source += '[^/]'
    else source += char.replace(/[.+^${}()|[\]\\]/g, '\\$&')
  }
  return new RegExp(`^${source}$`)
}

/** Whether one concrete path falls under a rule glob. A plain path covers everything beneath it. */
export function pathMatchesGlob(glob: string, path: string): boolean {
  const target = normalizeScopePath(path)
  const pattern = glob.trim().replace(/\\/g, '/').replace(/^\.\//, '')
  if (!GLOB_CHARS.test(pattern)) {
    const base = normalizeScopePath(pattern)
    return base === '' || target === base || target.startsWith(`${base}/`)
  }
  return globToRegExp(pattern.replace(/\/+$/, '')).test(target)
}

function pathsMatch(globs: readonly string[], work: ExecutionWork): boolean {
  return (
    (work.changedPaths ?? []).some((path) =>
      globs.some((glob) => pathMatchesGlob(glob, path))
    ) ||
    (work.scopePaths ?? []).some((scope) =>
      globs.some((glob) => scopePathsOverlap(glob, scope))
    )
  )
}

export function ruleMatches(rule: ExecutionRule, work: ExecutionWork): boolean {
  const { paths, dataLevels, labels, issueTypes } = rule.match
  if (paths && !pathsMatch(paths, work)) return false
  if (dataLevels && (!work.dataLevel || !dataLevels.includes(work.dataLevel)))
    return false
  if (
    labels &&
    !labels.some((label) => work.labels.some((l) => lower(l) === lower(label)))
  )
    return false
  if (
    issueTypes &&
    !(
      work.issueType &&
      issueTypes.some((type) => lower(type) === lower(work.issueType!))
    )
  )
    return false
  return true
}

function violation(
  ruleIndex: number,
  rule: ExecutionRule,
  requirement: ExecutionPolicyViolation['requirement'],
  detail: string
): ExecutionPolicyViolation {
  return { ruleIndex, requirement, reason: rule.reason, detail }
}

function checkRule(
  ruleIndex: number,
  rule: ExecutionRule,
  subject: ExecutionSubject
): ExecutionPolicyViolation[] {
  const found: ExecutionPolicyViolation[] = []
  const { providers, dataTreatment, harnessFamilies } = rule.require
  const used = subject.providers.map(lower)
  if (providers?.deny) {
    const denied = providers.deny.map(lower)
    for (const provider of used.filter((p) => denied.includes(p)))
      found.push(
        violation(
          ruleIndex,
          rule,
          'provider-denied',
          `provider ${provider} is denied`
        )
      )
  }
  if (providers?.allow) {
    const allowed = providers.allow.map(lower)
    const outside = used.filter((p) => !allowed.includes(p))
    if (used.length === 0)
      found.push(
        violation(
          ruleIndex,
          rule,
          'provider-not-allowed',
          `the route's provider is not known; only ${allowed.join(', ')} may work here`
        )
      )
    for (const provider of outside)
      found.push(
        violation(
          ruleIndex,
          rule,
          'provider-not-allowed',
          `provider ${provider} is not allowed; only ${allowed.join(', ')} may work here`
        )
      )
  }
  if (harnessFamilies) {
    // A rule may name a tool by its launch name or its catalog key.
    const allowed = harnessFamilies.map(harnessCatalogKey)
    if (
      !subject.harness ||
      !allowed.includes(harnessCatalogKey(subject.harness))
    )
      found.push(
        violation(
          ruleIndex,
          rule,
          'harness-family',
          `harness ${subject.harness ?? 'unknown'} is not allowed; only ${allowed.join(', ')} may work here`
        )
      )
  }
  if (dataTreatment && subject.treatment !== 'deferred') {
    const { trainsOnInputs, zeroRetention } = subject.treatment
    if (dataTreatment.noTrainingOnInputs) {
      if (trainsOnInputs === true)
        found.push(
          violation(
            ruleIndex,
            rule,
            'training-on-inputs',
            'the account trains on its inputs'
          )
        )
      else if (trainsOnInputs === null)
        found.push(
          violation(
            ruleIndex,
            rule,
            'training-unknown',
            'it is not known whether the account trains on its inputs'
          )
        )
    }
    if (dataTreatment.zeroRetention && zeroRetention !== true)
      found.push(
        violation(
          ruleIndex,
          rule,
          zeroRetention === null ? 'zero-retention-unknown' : 'zero-retention',
          zeroRetention === null
            ? 'it is not known whether the account keeps no copy of its inputs'
            : 'the account does not have zero retention'
        )
      )
  }
  return found
}

/** Checks the subject against every rule that matches the work. */
export function evaluateExecutionRules(
  rules: readonly ExecutionRule[],
  work: ExecutionWork,
  subject: ExecutionSubject
): ExecutionEvaluation {
  const evaluation: ExecutionEvaluation = {
    matched: [],
    violations: [],
    reviewers: [],
  }
  rules.forEach((rule, index) => {
    if (!ruleMatches(rule, work)) return
    evaluation.matched.push(index)
    evaluation.violations.push(...checkRule(index, rule, subject))
    if (rule.require.reviewer)
      evaluation.reviewers.push({
        ruleIndex: index,
        modelFamilies: [...rule.require.reviewer.modelFamilies],
      })
  })
  return evaluation
}

export function familyMatches(
  pattern: string,
  family: string,
  ancestors?: readonly string[] | null
): boolean {
  const want = lower(pattern)
  const have = lower(family)
  if (want.endsWith('*')) {
    const prefix = want.slice(0, -1)
    return (
      have.startsWith(prefix) ||
      (ancestors != null &&
        ancestors.some((ancestor) => lower(ancestor).startsWith(prefix)))
    )
  }
  if (want === have) return true
  if (ancestors != null) {
    return ancestors.some((ancestor) => lower(ancestor) === want)
  }
  // Fallback when a family row is missing: accept a hyphen-delimited child prefix.
  return have.startsWith(`${want}-`)
}

/**
 * Whether `reviewer` meets every required reviewer. It must be a different
 * Execution than the worker, must not have been started by the worker, and its
 * model family (or an ancestor in `AiModelFamily`) must match each requirement.
 */
export function reviewerSatisfies(
  reviewers: readonly ExecutionPolicyReviewer[],
  worker: { id: string },
  reviewer: {
    id: string
    parentExecutionId: string | null
    modelFamily?: string | null
    modelFamilyAncestors?: readonly string[] | null
  },
  familyAncestors?: readonly string[] | null
): boolean {
  if (reviewer.id === worker.id || reviewer.parentExecutionId === worker.id)
    return false
  const family = reviewer.modelFamily ?? null
  const ancestors =
    familyAncestors !== undefined
      ? familyAncestors
      : (reviewer.modelFamilyAncestors ?? null)
  return reviewers.every(
    (required) =>
      family !== null &&
      required.modelFamilies.some((pattern) =>
        familyMatches(pattern, family, ancestors)
      )
  )
}

/**
 * Evaluates `reviewerSatisfies` after loading the reviewer's family ancestors
 * in one query via the AI catalog repository. Falls back to prefix matching
 * when no `AiModelFamily` row exists for the reviewer's family.
 */
export async function reviewerSatisfiesWithCatalog(
  reviewers: readonly ExecutionPolicyReviewer[],
  worker: { id: string },
  reviewer: {
    id: string
    parentExecutionId: string | null
    modelFamily?: string | null
  },
  loadAncestors: (
    familyKey: string
  ) => Promise<string[] | null> = findModelFamilyAncestors
): Promise<boolean> {
  if (reviewer.id === worker.id || reviewer.parentExecutionId === worker.id)
    return false
  const family = reviewer.modelFamily ?? null
  if (!family) return reviewers.length === 0
  const ancestors = await loadAncestors(family)
  return reviewerSatisfies(reviewers, worker, reviewer, ancestors)
}

/** One sentence naming the rule and the reason, for an error or a notice. */
export function describeViolation(
  violationFound: ExecutionPolicyViolation
): string {
  return `Execution rule ${violationFound.ruleIndex + 1}: ${violationFound.detail}. ${violationFound.reason}`
}
