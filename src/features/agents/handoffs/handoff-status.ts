import {
  outsidePullRequestWaitsForReview,
  type OutsidePullRequest,
  type WorkHandoff,
  type WorkHandoffItem,
  type WorkHandoffItemStatus,
} from '@876/projects/contracts'
import type { StatusTone } from '@/features/projects/status-tones'

/** A cloud agent this quiet may have stopped, but only a person can tell (D06). */
export const QUIET_AFTER_SECONDS = 2 * 60 * 60
const RECENTLY_CLOSED_SECONDS = 24 * 60 * 60

/** Handoffs that closed before this are history, not part of the live view. */
export const handoffsClosedAfter = (now: number) =>
  now - RECENTLY_CLOSED_SECONDS

export type HandoffStatus = { text: string; tone: StatusTone }

/** "6 min", "3 h", "4 days"; null under a minute. */
function elapsed(from: number, now: number): string | null {
  const minutes = Math.floor(Math.max(0, now - from) / 60)
  if (minutes < 1) return null
  if (minutes < 60) return `${minutes} min`
  const hours = Math.floor(minutes / 60)
  return hours < 48 ? `${hours} h` : `${Math.floor(hours / 24)} days`
}

export function handoffAgo(from: number, now: number): string {
  const time = elapsed(from, now)
  return time ? `${time} ago` : 'just now'
}

/**
 * What is known about a handoff, in words. 876 cannot see a cloud agent, so
 * this never says that one is running: only when it last said something.
 */
export function handoffStatus(
  handoff: WorkHandoff,
  now: number
): HandoffStatus {
  if (handoff.status === 'closed') {
    const ago = handoffAgo(handoff.closedAt ?? handoff.createdAt, now)
    if (handoff.closeReason !== 'finished')
      return { text: `Closed ${ago}`, tone: 'neutral' }
    const review = handoff.items.some((item) => item.awaitingReview)
    return {
      text: review ? `Finished ${ago}, ready for review` : `Finished ${ago}`,
      tone: 'positive',
    }
  }
  const blocked = handoff.items.find((item) => item.status === 'blocked')
  if (blocked)
    return {
      text: blocked.message ? `Blocked: ${blocked.message}` : 'Blocked',
      tone: 'negative',
    }
  if (!handoff.key) return { text: 'No updates expected', tone: 'neutral' }
  if (handoff.key.state !== 'active' || handoff.key.expiresAt <= now)
    return { text: 'Reporting has stopped', tone: 'warning' }

  const started = handoff.items.filter((item) => item.startedAt !== null)
  if (started.length === 0)
    return { text: 'Waiting for the first update', tone: 'neutral' }
  const contact =
    handoff.lastContactAt ??
    Math.max(...started.map((item) => item.startedAt ?? handoff.createdAt))
  return now - contact >= QUIET_AFTER_SECONDS
    ? { text: `No update for ${elapsed(contact, now)}`, tone: 'warning' }
    : { text: `Updated ${handoffAgo(contact, now)}`, tone: 'neutral' }
}

export const HANDOFF_ITEM_STATUS: Record<
  WorkHandoffItemStatus,
  { label: string; tone: StatusTone }
> = {
  waiting: { label: 'Waiting', tone: 'neutral' },
  working: { label: 'Working', tone: 'info' },
  blocked: { label: 'Blocked', tone: 'negative' },
  finished: { label: 'Finished', tone: 'positive' },
  released: { label: 'Released', tone: 'neutral' },
}

/** The item a card is about: what needs a person, else what is in hand or next. */
export function currentHandoffItem(
  handoff: WorkHandoff
): WorkHandoffItem | null {
  for (const status of ['blocked', 'working', 'waiting'] as const) {
    const item = handoff.items.find((entry) => entry.status === status)
    if (item) return item
  }
  return (
    handoff.items.findLast((item) => item.status === 'finished') ??
    handoff.items.at(-1) ??
    null
  )
}

export type HandoffFilters = {
  state: 'live' | 'ended' | 'all'
  harness: string
  projectId: string
  /**
   * Only handoffs this person made, and those with no recorded creator; null
   * shows everyone's.
   */
  createdByUserId: string | null
}

export function filterHandoffs(
  handoffs: readonly WorkHandoff[],
  filters: HandoffFilters
): WorkHandoff[] {
  const harness = filters.harness.trim().toLowerCase()
  const projectId = filters.projectId.trim()
  return handoffs.filter(
    (handoff) =>
      (filters.state !== 'ended' || handoff.status === 'closed') &&
      (!harness || handoff.harness === harness) &&
      (!projectId || handoff.projectId === projectId) &&
      (filters.createdByUserId === null ||
        (handoff.createdByUserId ?? filters.createdByUserId) ===
          filters.createdByUserId)
  )
}

/** What an outside pull request needs, when it needs something. */
export function outsidePullRequestStatus(
  pullRequest: OutsidePullRequest
): HandoffStatus | null {
  if (pullRequest.draft) return { text: 'Draft', tone: 'neutral' }
  if (pullRequest.checksState === 'FAILING')
    return { text: 'Checks failing', tone: 'negative' }
  return outsidePullRequestWaitsForReview(pullRequest)
    ? { text: 'Needs review', tone: 'info' }
    : null
}

/**
 * The outside pull requests that get a row of their own. One held by a handoff
 * on the page is shown there; all of them are open, so none is history.
 */
export function outsideRows(
  pullRequests: readonly OutsidePullRequest[],
  filters: Pick<HandoffFilters, 'state' | 'harness'>,
  handoffs: readonly WorkHandoff[]
): OutsidePullRequest[] {
  if (filters.state === 'ended') return []
  const harness = filters.harness.trim().toLowerCase()
  const held = new Set(
    handoffs
      .filter((handoff) => handoff.status === 'open')
      .map((handoff) => handoff.id)
  )
  return pullRequests.filter(
    (pullRequest) =>
      (!harness || pullRequest.agent === harness) &&
      !(pullRequest.handoffId && held.has(pullRequest.handoffId))
  )
}
