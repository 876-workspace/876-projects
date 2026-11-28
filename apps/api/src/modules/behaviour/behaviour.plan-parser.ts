import type {
  BehaviourCategory,
  PlannedBehaviourChange,
  PlannedBehaviourChangeKind,
  UnexpectedBehaviourChange,
} from '@876/projects/contracts'

const HEADING_RE = /^#{1,6}\s+(?:behaviour|behavior)\s+changes?\s*$/i
const NEXT_HEADING_RE = /^#{1,6}\s+\S/

const KIND_ALIASES: Record<string, PlannedBehaviourChangeKind> = {
  added: 'added',
  add: 'added',
  new: 'added',
  changed: 'changed',
  change: 'changed',
  modified: 'changed',
  updated: 'changed',
  fixed: 'changed',
  removed: 'removed',
  remove: 'removed',
  deleted: 'removed',
  unchanged: 'unchanged',
  'unchanged on purpose': 'unchanged',
  'unchanged-on-purpose': 'unchanged',
  kept: 'unchanged',
}

function normalizeKind(raw: string): PlannedBehaviourChangeKind | null {
  const cleaned = raw
    .toLowerCase()
    .replace(/[*_`]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  return KIND_ALIASES[cleaned] ?? null
}

function extractRecommended(text: string): {
  summary: string
  recommendedAnswer: string | null
} {
  const match = text.match(
    /(?:^|[.;]\s+|\s+[-–—]\s+)(?:recommended(?:\s+answer)?|recommendation)\s*:\s*(.+)$/i
  )
  if (!match) return { summary: text.trim(), recommendedAnswer: null }
  const summary = text.slice(0, match.index).replace(/[;.\s-]+$/, '').trim()
  const recommendedAnswer = match[1]?.trim() || null
  return {
    summary: summary || text.trim(),
    recommendedAnswer,
  }
}

function parseBulletLine(line: string): PlannedBehaviourChange | null {
  const trimmed = line.replace(/^\s*(?:[-*+]|\d+[.)])\s+/, '').trim()
  if (!trimmed) return null

  // Formats supported:
  // - **Changed** (invoicing): Late fee grace period moves from 7 to 14 days
  // - [changed] invoicing: Late fee grace period moves from 7 to 14 days
  // - Unchanged on purpose (tax): Rounding stays half-up
  // - Added: Draft invoices can be emailed
  const bracketed = trimmed.match(
    /^\[([^\]]+)\]\s*(?:([a-z0-9._-]+)\s*[:–—-]\s*)?(.+)$/i
  )
  if (bracketed) {
    const kind = normalizeKind(bracketed[1] ?? '')
    if (kind) {
      const { summary, recommendedAnswer } = extractRecommended(
        bracketed[3] ?? ''
      )
      return {
        kind,
        entityRef: bracketed[2]?.trim() || null,
        summary,
        recommendedAnswer,
      }
    }
  }

  const labeled = trimmed.match(
    /^(?:\*\*|__)?(added|add|new|changed|change|modified|updated|fixed|removed|remove|deleted|unchanged\s+on\s+purpose|unchanged-on-purpose|unchanged|kept)(?:\*\*|__)?(?:\s*\(([^)]+)\))?\s*[:–—-]\s*(.+)$/i
  )
  if (labeled) {
    const kind = normalizeKind(labeled[1] ?? '')
    if (kind) {
      const { summary, recommendedAnswer } = extractRecommended(
        labeled[3] ?? ''
      )
      return {
        kind,
        entityRef: labeled[2]?.trim() || null,
        summary,
        recommendedAnswer,
      }
    }
  }

  return null
}

function parseTableRow(line: string): PlannedBehaviourChange | null {
  if (!line.trim().startsWith('|')) return null
  const cells = line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((cell) => cell.trim())
  if (cells.length < 2) return null
  if (cells.every((cell) => /^:?-{2,}:?$/.test(cell))) return null
  const kind = normalizeKind(cells[0] ?? '')
  if (!kind) return null
  if (cells.length >= 3) {
    const entityRef = cells[1]?.replace(/`/g, '').trim() || null
    const rawSummary = cells[2] ?? ''
    const recCell = cells[3]?.trim() || null
    const parsed = extractRecommended(rawSummary)
    return {
      kind,
      entityRef: entityRef === '-' || entityRef === '—' ? null : entityRef,
      summary: parsed.summary,
      recommendedAnswer: recCell || parsed.recommendedAnswer,
    }
  }
  const parsed = extractRecommended(cells[1] ?? '')
  return {
    kind,
    entityRef: null,
    summary: parsed.summary,
    recommendedAnswer: parsed.recommendedAnswer,
  }
}

/**
 * Extracts the "Behaviour change" list from a plan or Brief markdown body.
 * Returns null if the heading does not exist; returns an array (possibly empty)
 * when the section is present.
 */
export function parseBehaviourChangeSection(
  markdown: string | null | undefined
): PlannedBehaviourChange[] | null {
  if (!markdown) return null
  const lines = markdown.split(/\r?\n/)
  let start = -1
  let headingLevel = 2
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]!.trim()
    if (HEADING_RE.test(line)) {
      start = i + 1
      const hashes = line.match(/^(#{1,6})\s/)
      headingLevel = hashes?.[1]?.length ?? 2
      break
    }
  }
  if (start === -1) return null

  const items: PlannedBehaviourChange[] = []
  for (let i = start; i < lines.length; i += 1) {
    const raw = lines[i]!
    const trimmed = raw.trim()
    if (NEXT_HEADING_RE.test(trimmed)) {
      const hashes = trimmed.match(/^(#{1,6})\s/)
      const level = hashes?.[1]?.length ?? 6
      if (level <= headingLevel) break
    }
    if (!trimmed) continue
    const parsed = parseBulletLine(raw) ?? parseTableRow(raw)
    if (parsed && parsed.summary.length > 0) items.push(parsed)
  }
  return items
}

const STOP_WORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'from',
  'that',
  'this',
  'into',
  'when',
  'then',
  'will',
  'does',
  'have',
  'been',
  'were',
  'only',
  'now',
  'are',
  'was',
  'not',
  'all',
  'any',
  'its',
  'has',
  'can',
  'may',
  'per',
])

function tokensOf(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .split(' ')
      .filter((word) => word.length >= 3 && !STOP_WORDS.has(word))
  )
}

function normalizeRef(value: string | null | undefined): string {
  return (value ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

function entityMatches(
  plannedRef: string | null,
  recorded: {
    entityId?: string | null
    entityKey?: string | null
    entityName?: string | null
  }
): boolean {
  if (!plannedRef) return true
  const target = normalizeRef(plannedRef)
  if (!target) return true
  const candidates = [
    normalizeRef(recorded.entityId),
    normalizeRef(recorded.entityKey),
    normalizeRef(recorded.entityName),
  ].filter(Boolean)
  return candidates.some(
    (candidate) =>
      candidate === target ||
      candidate.includes(target) ||
      target.includes(candidate)
  )
}

function categoryCompatible(
  plannedKind: PlannedBehaviourChangeKind,
  recordedCategory: BehaviourCategory
): boolean {
  if (plannedKind === 'unchanged') return false
  if (plannedKind === recordedCategory) return true
  if (plannedKind === 'changed' && recordedCategory === 'fixed') return true
  return false
}

function tokenOverlap(a: string, b: string): number {
  const ta = tokensOf(a)
  const tb = tokensOf(b)
  if (ta.size === 0 || tb.size === 0) return 0
  let common = 0
  for (const token of ta) if (tb.has(token)) common += 1
  return common / Math.min(ta.size, tb.size)
}

export type ComparableRecordedChange = {
  id: string
  entityId: string | null
  entityKey?: string | null
  entityName?: string | null
  category: BehaviourCategory
  summary: string
}

/**
 * Compares recorded BehaviourChange entries against a plan/Brief's
 * "Behaviour change" list. Any recorded change that was not declared, or that
 * altered something marked "unchanged on purpose", is flagged as unexpected.
 */
export function comparePlannedAndRecordedChanges(
  planned: readonly PlannedBehaviourChange[],
  recorded: readonly ComparableRecordedChange[]
): {
  matchedIds: string[]
  unexpected: UnexpectedBehaviourChange[]
} {
  if (planned.length === 0) {
    return { matchedIds: [], unexpected: [] }
  }
  const declaredChanges = planned.filter((item) => item.kind !== 'unchanged')
  const unchangedItems = planned.filter((item) => item.kind === 'unchanged')

  const matchedIds: string[] = []
  const unexpected: UnexpectedBehaviourChange[] = []

  for (const change of recorded) {
    const violatedUnchanged = unchangedItems.find(
      (item) =>
        entityMatches(item.entityRef, change) &&
        (item.entityRef !== null || tokenOverlap(item.summary, change.summary) >= 0.35) &&
        (tokenOverlap(item.summary, change.summary) >= 0.35 ||
          (item.entityRef !== null &&
            !declaredChanges.some((d) => entityMatches(d.entityRef, change))))
    )
    if (violatedUnchanged) {
      unexpected.push({
        changeId: change.id,
        entityId: change.entityId,
        entityKey: change.entityKey ?? null,
        summary: change.summary,
        category: change.category,
        reason: `Plan marked "${violatedUnchanged.summary}" as unchanged on purpose.`,
      })
      continue
    }

    const match = declaredChanges.find((item) => {
      if (!categoryCompatible(item.kind, change.category)) return false
      if (!entityMatches(item.entityRef, change)) return false
      const overlap = tokenOverlap(item.summary, change.summary)
      if (overlap >= 0.3) return true
      // If both name the same entity and there is only one planned change of
      // that kind for that entity, match even if wording differed.
      if (item.entityRef !== null) {
        const sameEntityKind = declaredChanges.filter(
          (candidate) =>
            candidate.entityRef !== null &&
            normalizeRef(candidate.entityRef) === normalizeRef(item.entityRef) &&
            categoryCompatible(candidate.kind, change.category)
        )
        if (sameEntityKind.length === 1) return true
      }
      return false
    })

    if (match) {
      matchedIds.push(change.id)
    } else {
      unexpected.push({
        changeId: change.id,
        entityId: change.entityId,
        entityKey: change.entityKey ?? null,
        summary: change.summary,
        category: change.category,
        reason: 'Not listed in the plan or Brief Behaviour change list.',
      })
    }
  }

  return { matchedIds, unexpected }
}
