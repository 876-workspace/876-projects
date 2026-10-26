import {
  DEFAULT_ISSUE_DISPLAY,
  issueDisplaySchema,
  type IssueDisplayState,
} from '@876/projects/contracts'

const PREFIX = '876:issues:display'

function storageKey(orgId: string, userId: string): string {
  return `${PREFIX}:${orgId}:${userId}`
}

/** Every storage access is optional: private modes and SSR render defaults. */
export function loadIssueDisplayPreference(
  orgId: string | undefined,
  userId: string | undefined
): IssueDisplayState | null {
  if (!orgId || !userId) return null
  try {
    const raw = window.localStorage.getItem(storageKey(orgId, userId))
    if (!raw) return null
    const parsed = issueDisplaySchema.safeParse(JSON.parse(raw))
    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
}

export function saveIssueDisplayPreference(
  orgId: string | undefined,
  userId: string | undefined,
  display: IssueDisplayState
): void {
  if (!orgId || !userId) return
  try {
    window.localStorage.setItem(
      storageKey(orgId, userId),
      JSON.stringify(issueDisplaySchema.parse(display))
    )
  } catch {
    // Storage can be unavailable or full; the URL still carries the choice.
  }
}

export function clearIssueDisplayPreference(
  orgId: string | undefined,
  userId: string | undefined
): void {
  if (!orgId || !userId) return
  try {
    window.localStorage.removeItem(storageKey(orgId, userId))
  } catch {
    // Nothing to clear when storage is unavailable.
  }
}

export function displayStatesEqual(
  left: IssueDisplayState,
  right: IssueDisplayState
): boolean {
  return JSON.stringify(left) === JSON.stringify(right)
}

export function isDefaultIssueDisplay(display: IssueDisplayState): boolean {
  return displayStatesEqual(display, {
    ...DEFAULT_ISSUE_DISPLAY,
    properties: [...DEFAULT_ISSUE_DISPLAY.properties],
  })
}
