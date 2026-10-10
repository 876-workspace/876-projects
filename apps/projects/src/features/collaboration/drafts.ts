/**
 * Local unsaved-draft preservation (D2 V1 minimum). Drafts live in
 * localStorage only, never touch the server, and are keyed by
 * tenant/user/project/page so users and tenants cannot see each other's
 * unsaved work. No published revision is ever created from a draft.
 */

export const DRAFT_VERSION = 1
export const DRAFT_MAX_BYTES = 1024 * 1024

export interface DraftScope {
  tenantId: string
  userId: string
  projectId: string
  /** Page id, or null for a not-yet-created page (one slot per kind). */
  pageId: string | null
  kind: 'plan' | 'wiki'
}

export type DraftValue =
  | { contentFormat: 'markdown'; body: string }
  | { contentFormat: 'richdoc'; content: unknown }

export interface PlanWikiDraft {
  version: typeof DRAFT_VERSION
  baseRevisionId: string | null
  title: string
  /** Plan summary; wiki pages always store null. */
  summary: string | null
  value: DraftValue
  savedAt: number
}

export type DraftStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

export type SaveDraftResult =
  { ok: true } | { ok: false; reason: 'unavailable' | 'too-large' | 'quota' }

export function draftKey(scope: DraftScope): string {
  const parts = [
    scope.tenantId,
    scope.userId,
    scope.projectId,
    scope.kind,
    scope.pageId ?? 'new',
  ].map((part) => encodeURIComponent(part))
  return `876.projects.draft.v${DRAFT_VERSION}.${parts.join('.')}`
}

function isDraftValue(value: unknown): value is DraftValue {
  if (typeof value !== 'object' || value === null) return false
  const record = value as Record<string, unknown>
  if (record.contentFormat === 'markdown')
    return typeof record.body === 'string'
  if (record.contentFormat === 'richdoc') return record.content !== undefined
  return false
}

function isDraft(raw: unknown): raw is PlanWikiDraft {
  if (typeof raw !== 'object' || raw === null) return false
  const record = raw as Record<string, unknown>
  return (
    record.version === DRAFT_VERSION &&
    (typeof record.baseRevisionId === 'string' ||
      record.baseRevisionId === null) &&
    typeof record.title === 'string' &&
    (typeof record.summary === 'string' || record.summary === null) &&
    typeof record.savedAt === 'number' &&
    isDraftValue(record.value)
  )
}

/** Loads a draft; corrupt or foreign payloads read as absent. */
export function loadDraft(
  storage: DraftStorage | null | undefined,
  scope: DraftScope
): PlanWikiDraft | null {
  if (!storage) return null
  let raw: string | null
  try {
    raw = storage.getItem(draftKey(scope))
  } catch {
    return null
  }
  if (!raw) return null
  try {
    const parsed: unknown = JSON.parse(raw)
    return isDraft(parsed) ? parsed : null
  } catch {
    return null
  }
}

export function saveDraft(
  storage: DraftStorage | null | undefined,
  scope: DraftScope,
  draft: Omit<PlanWikiDraft, 'version'>
): SaveDraftResult {
  if (!storage) return { ok: false, reason: 'unavailable' }
  const payload: PlanWikiDraft = { ...draft, version: DRAFT_VERSION }
  let serialized: string
  try {
    serialized = JSON.stringify(payload)
  } catch {
    return { ok: false, reason: 'unavailable' }
  }
  if (serialized.length > DRAFT_MAX_BYTES)
    return { ok: false, reason: 'too-large' }
  try {
    storage.setItem(draftKey(scope), serialized)
  } catch (error) {
    return {
      ok: false,
      reason:
        error instanceof DOMException &&
        (error.name === 'QuotaExceededError' ||
          error.name === 'NS_ERROR_DOM_QUOTA_REACHED')
          ? 'quota'
          : 'unavailable',
    }
  }
  return { ok: true }
}

export function clearDraft(
  storage: DraftStorage | null | undefined,
  scope: DraftScope
): void {
  if (!storage) return
  try {
    storage.removeItem(draftKey(scope))
  } catch {
    // Clearing is best-effort; a stuck draft surfaces via the banner.
  }
}

/**
 * A draft is stale when the server moved on from the revision it was
 * based on. Stale drafts are never auto-applied; the banner offers
 * deliberate restore or discard.
 */
export function isDraftStale(
  draft: PlanWikiDraft,
  currentRevisionId: string | null
): boolean {
  if (draft.baseRevisionId === null || currentRevisionId === null) return false
  return draft.baseRevisionId !== currentRevisionId
}

export function draftEqualsInitial(
  draft: PlanWikiDraft,
  title: string,
  summary: string | null,
  value: DraftValue
): boolean {
  if (draft.title !== title) return false
  if (draft.summary !== summary) return false
  return JSON.stringify(draft.value) === JSON.stringify(value)
}
