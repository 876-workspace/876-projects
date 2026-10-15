import { z } from 'zod'

export const nativeChecklistSnapshotSchema = z.object({
  object: z.literal('native-checklist-snapshot'),
  id: z.string(),
  runId: z.string(),
  sessionId: z.string(),
  createdAt: z.number(),
  syncStatus: z.enum(['pending', 'synced', 'degraded']),
  items: z.array(
    z.object({
      externalTaskId: z.string(),
      title: z.string(),
      status: z.string().optional(),
      activeForm: z.string().nullable().optional(),
      effectiveTaskClass: z.string(),
      headlineEligible: z.boolean(),
      lintCodes: z.array(z.string()),
    })
  ),
})
export type NativeChecklistSnapshot = z.infer<
  typeof nativeChecklistSnapshotSchema
>

/**
 * 876 Projects Work Structure v3 — native todo mirror identity.
 *
 * The model writes one good native todo list; software mirrors it.
 * Identity survives rewording: a renamed item keeps its Task, and a missing
 * item becomes `removed` in native history rather than silently vanishing.
 * Mirror failure never blocks authorized work.
 */

export type NativeTodoStatus =
  'pending' | 'in-progress' | 'blocked' | 'completed' | 'canceled' | 'skipped'

export type NativeTodoSnapshotItem = {
  /** Stable native ID when the harness exposes one. */
  nativeId?: string | null
  title: string
  activeForm?: string | null
  status: NativeTodoStatus
  position?: number
}

export type KnownTaskIdentity = {
  taskId: string
  externalTaskId: string
  title: string
  activeForm?: string | null
}

export type MirrorDecision =
  | { kind: 'matched'; taskId: string; externalTaskId: string }
  | { kind: 'create' }
  | { kind: 'removed'; taskId: string; externalTaskId: string }

const PARENTHETICAL_SUFFIX = /\s*\((task|step|item)\s*\d+\)\s*$/i
const TRAILING_ELLIPSIS = /[….]+$/u

/** Normalize for identity comparison: lowercase, collapse whitespace. */
export function normalizeTodoTitle(title: string): string {
  return title.toLowerCase().replace(/\s+/g, ' ').trim()
}

/**
 * Strip harness-added parenthetical suffixes such as " (task 7)" so that
 * "Materialize runtime modules..." and "Materialize runtime modules...
 * (task 7)" reconcile to one Task.
 */
export function stripParentheticalSuffix(title: string): string {
  return title.replace(PARENTHETICAL_SUFFIX, '').trim()
}

export function todoIdentityKey(
  title: string,
  activeForm?: string | null
): string {
  const base = normalizeTodoTitle(stripParentheticalSuffix(title))
  if (activeForm?.trim())
    return `${base} :: ${normalizeTodoTitle(stripParentheticalSuffix(activeForm))}`
  return base
}

function tokenSet(value: string): Set<string> {
  return new Set(
    normalizeTodoTitle(stripParentheticalSuffix(value))
      .split(' ')
      .filter((token) => token.length > 1 || /^\d+$/.test(token))
  )
}

/** Jaccard similarity over significant tokens, 0–1. */
export function titleSimilarity(a: string, b: string): number {
  const setA = tokenSet(a)
  const setB = tokenSet(b)
  if (setA.size === 0 || setB.size === 0) return 0
  let intersection = 0
  for (const token of setA) if (setB.has(token)) intersection += 1
  const union = setA.size + setB.size - intersection
  return union === 0 ? 0 : intersection / union
}

const FUZZY_MATCH_THRESHOLD = 0.6
const FUZZY_CONFIDENCE_MARGIN = 0.15

function matchScore(
  a: string,
  b: string,
  activeFormA?: string | null,
  activeFormB?: string | null
): number {
  const keyA = normalizeTodoTitle(stripParentheticalSuffix(a)).replace(
    TRAILING_ELLIPSIS,
    ''
  )
  const keyB = normalizeTodoTitle(stripParentheticalSuffix(b)).replace(
    TRAILING_ELLIPSIS,
    ''
  )
  if (keyA === keyB) return 2
  // Numeric plan positions and sibling identifiers must survive fallback matching.
  if ((a.match(/\d+/g) ?? []).join(',') !== (b.match(/\d+/g) ?? []).join(','))
    return 0
  if (
    activeFormA?.trim() &&
    activeFormB?.trim() &&
    normalizeTodoTitle(activeFormA) === normalizeTodoTitle(activeFormB)
  )
    return 1.5
  return titleSimilarity(a, b)
}

export function todoTitlesMatch(
  a: string,
  b: string,
  activeFormA?: string | null,
  activeFormB?: string | null
): boolean {
  return matchScore(a, b, activeFormA, activeFormB) >= FUZZY_MATCH_THRESHOLD
}

export type ReconcileResult = {
  decisions: Map<number, MirrorDecision>
  removed: KnownTaskIdentity[]
}

/**
 * Reconcile a native snapshot against known Task identities.
 * Returns a per-snapshot-index decision plus identities absent from the
 * snapshot (which become `removed` in native history).
 */
export function reconcileTodoSnapshot(
  snapshot: NativeTodoSnapshotItem[],
  known: KnownTaskIdentity[]
): ReconcileResult {
  const decisions = new Map<number, MirrorDecision>()
  const claimed = new Set<string>()

  snapshot.forEach((item, index) => {
    const byNativeId =
      item.nativeId != null
        ? known.find(
            (entry) =>
              entry.externalTaskId === item.nativeId &&
              !claimed.has(entry.taskId)
          )
        : undefined
    if (byNativeId) {
      claimed.add(byNativeId.taskId)
      decisions.set(index, {
        kind: 'matched',
        taskId: byNativeId.taskId,
        externalTaskId: byNativeId.externalTaskId,
      })
      return
    }

    const candidates = known
      .filter((entry) => !claimed.has(entry.taskId))
      .map((entry) => ({
        entry,
        score: matchScore(
          item.title,
          entry.title,
          item.activeForm,
          entry.activeForm
        ),
      }))
      .sort((a, b) => b.score - a.score)
    const [best, second] = candidates
    const fuzzy =
      best &&
      best.score >= FUZZY_MATCH_THRESHOLD &&
      (!second || best.score - second.score >= FUZZY_CONFIDENCE_MARGIN)
        ? best.entry
        : undefined
    if (fuzzy) {
      claimed.add(fuzzy.taskId)
      decisions.set(index, {
        kind: 'matched',
        taskId: fuzzy.taskId,
        externalTaskId: fuzzy.externalTaskId,
      })
      return
    }

    decisions.set(index, { kind: 'create' })
  })

  const removed = known.filter((entry) => !claimed.has(entry.taskId))
  return { decisions, removed }
}
