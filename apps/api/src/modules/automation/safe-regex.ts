/**
 * Branch regex rules run on untrusted branch names, so patterns are length
 * capped and screened for constructs that backtrack catastrophically before
 * they are saved. Matching is anchored to the whole branch name and the input
 * is capped, so a pattern that passes cannot run unbounded.
 */

export const MAX_BRANCH_REGEX_LENGTH = 200
export const MAX_BRANCH_INPUT_LENGTH = 255
const MAX_UNBOUNDED_QUANTIFIERS = 3
const MAX_REPEAT_COUNT = 100
/** Largest repeat count allowed on a group that contains an alternation. */
const MAX_ALTERNATION_REPEAT = 3

export type RegexValidation = { ok: true } | { ok: false; reason: string }

const reject = (reason: string): RegexValidation => ({ ok: false, reason })

type Group = { quantified: boolean; alternation: boolean }

/** Linear scan; no regex engine runs until the pattern passes. */
export function validateBranchRegex(pattern: string): RegexValidation {
  if (pattern.length === 0) return reject('empty')
  if (pattern.length > MAX_BRANCH_REGEX_LENGTH) return reject('too-long')
  if (/\\[1-9]|\\k</.test(pattern)) return reject('backreference')
  if (/\(\?[=!]|\(\?<[=!]/.test(pattern)) return reject('lookaround')
  const stack: Group[] = []
  let unbounded = 0
  let inClass = false
  let lastClosed: Group | null = null
  for (let index = 0; index < pattern.length; index++) {
    const char = pattern[index]!
    if (char === '\\') {
      index++
      lastClosed = null
      continue
    }
    if (inClass) {
      if (char === ']') inClass = false
      continue
    }
    if (char === '[') {
      inClass = true
      lastClosed = null
      continue
    }
    if (char === '(') {
      stack.push({ quantified: false, alternation: false })
      lastClosed = null
      continue
    }
    if (char === '|') {
      const top = stack[stack.length - 1]
      if (top) top.alternation = true
      lastClosed = null
      continue
    }
    if (char === ')') {
      lastClosed = stack.pop() ?? null
      const parent = stack[stack.length - 1]
      if (lastClosed?.quantified && parent) parent.quantified = true
      // Wrapping a group in another keeps its alternation: ((a|aa))+.
      if (lastClosed?.alternation && parent) parent.alternation = true
      continue
    }
    let unboundedHere = false
    let boundedHere = false
    let repeatMax = Infinity
    let width = 1
    if (char === '*' || char === '+') unboundedHere = true
    else if (char === '?') {
      boundedHere = true
      repeatMax = 1
    } else if (char === '{') {
      const close = pattern.indexOf('}', index)
      const body = close === -1 ? '' : pattern.slice(index + 1, close)
      const range = /^(\d{1,5})(,(\d{0,5}))?$/.exec(body)
      if (!range) {
        lastClosed = null
        continue
      }
      width = body.length + 2
      const max =
        range[2] === undefined
          ? Number(range[1])
          : range[3] === ''
            ? Infinity
            : Number(range[3])
      if (max === Infinity) unboundedHere = true
      else {
        if (max > MAX_REPEAT_COUNT) return reject('repeat-too-large')
        boundedHere = true
        repeatMax = max
      }
    } else {
      lastClosed = null
      continue
    }
    if (unboundedHere) {
      unbounded++
      if (unbounded > MAX_UNBOUNDED_QUANTIFIERS)
        return reject('too-many-quantifiers')
    }
    if (lastClosed && (unboundedHere || boundedHere)) {
      // A quantified group that contains its own quantifier or an alternation
      // is the classic catastrophic shape: (a+)+, (a|aa)*, (a*){2,}.
      // A bounded repeat of an alternation is just as bad when the bound is
      // large: (a|aa){1,100}.
      if (
        lastClosed.quantified ||
        (lastClosed.alternation &&
          (unboundedHere || repeatMax > MAX_ALTERNATION_REPEAT))
      )
        return reject('nested-quantifier')
    }
    const top = stack[stack.length - 1]
    if (top) top.quantified = true
    // A quantifier directly applied to a group marks the group's parent too.
    lastClosed = null
    index += width - 1
    // lazy or possessive suffix
    if (pattern[index + 1] === '?') index++
  }
  if (stack.length > 0 || inClass) return reject('unbalanced')
  try {
    new RegExp(`^(?:${pattern})$`)
  } catch {
    return reject('invalid')
  }
  return { ok: true }
}

/** Never throws: an unsafe or invalid stored pattern simply does not match. */
export function branchRegexMatches(pattern: string, branch: string): boolean {
  if (!validateBranchRegex(pattern).ok) return false
  if (branch.length > MAX_BRANCH_INPUT_LENGTH) return false
  return new RegExp(`^(?:${pattern})$`).test(branch)
}
