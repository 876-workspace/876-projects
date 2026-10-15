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
      .filter((token) => token.length > 2)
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

export function todoTitlesMatch(
  a: string,
  b: string,
  activeFormA?: string | null,
  activeFormB?: string | null
): boolean {
  const keyA = normalizeTodoTitle(stripParentheticalSuffix(a))
  const keyB = normalizeTodoTitle(stripParentheticalSuffix(b))
  if (keyA === keyB) return true
  if (keyA.length > 0 && (keyB.startsWith(keyA) || keyA.startsWith(keyB)))
    return true
  const tokensA = tokenSet(a)
  const tokensB = tokenSet(b)
  const [smaller, larger] =
    tokensA.size <= tokensB.size ? [tokensA, tokensB] : [tokensB, tokensA]
  if (smaller.size > 0 && [...smaller].every((token) => larger.has(token)))
    return true
  if (
    activeFormA?.trim() &&
    activeFormB?.trim() &&
    normalizeTodoTitle(stripParentheticalSuffix(activeFormA)) ===
      normalizeTodoTitle(stripParentheticalSuffix(activeFormB))
  )
    return true
  return titleSimilarity(a, b) >= FUZZY_MATCH_THRESHOLD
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

    const fuzzy = known.find(
      (entry) =>
        !claimed.has(entry.taskId) &&
        todoTitlesMatch(
          item.title,
          entry.title,
          item.activeForm,
          entry.activeForm
        )
    )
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
