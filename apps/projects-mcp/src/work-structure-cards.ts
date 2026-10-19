import { systemGuidanceSeed } from '@876/projects/guidance'
import { createHash } from 'node:crypto'
import { guidanceSessionKey } from './work-session'

/**
 * 876 Projects Work Structure v3 — server-driven guide cards.
 *
 * Each detailed card is delivered inside the first relevant tool response
 * in the session, then referenced by name only. Delivery state is held
 * by session and body digest. Inactive sessions expire after four hours.
 */

export const WORK_STRUCTURE_CARD_SLUGS = [
  'projects/tracking-only',
  'projects/work-structure',
  'projects/tasks',
  'projects/pr-lifecycle',
] as const

export type WorkStructureCardSlug = (typeof WORK_STRUCTURE_CARD_SLUGS)[number]

const TOOL_TO_CARDS: Record<string, WorkStructureCardSlug[]> = {
  development_work_prepare: [
    'projects/tracking-only',
    'projects/work-structure',
  ],
  issue_create: ['projects/work-structure'],
  run_tasks_sync: ['projects/tasks'],
  run_tasks_create: ['projects/tasks'],
  issue_development_link: ['projects/pr-lifecycle'],
  verification_create: ['projects/pr-lifecycle'],
  runs_complete: ['projects/pr-lifecycle'],
}

const delivered = new Map<string, { cards: Set<string>; expiresAt: number }>()

/**
 * Clients without a resolvable harness session identity (tests, or hosts that
 * pass no native session env) share one anonymous session so the delivered
 * digest still prevents re-delivery on every call; the 4h expiry bounds it.
 */
const ANONYMOUS_SESSION_KEY = 'unbound'

/** Forget delivered cards (tests and session teardown). */
export function clearDeliveredCards(sessionKey?: string): void {
  if (sessionKey) delivered.delete(sessionKey)
  else delivered.clear()
}

export type DeliveredCard = { slug: string; name: string; body: string }

/**
 * Returns card bodies for `tool` that this session has not seen yet,
 * marking them delivered. Later calls return an empty array.
 */
export function takeUndeliveredCards(
  tool: string,
  sessionKey = guidanceSessionKey() ?? ANONYMOUS_SESSION_KEY
): DeliveredCard[] {
  const now = Date.now()
  for (const [key, session] of delivered)
    if (session.expiresAt <= now) delivered.delete(key)
  const slugs = TOOL_TO_CARDS[tool] ?? []
  const fresh: DeliveredCard[] = []
  for (const slug of slugs) {
    const entry = systemGuidanceSeed.find(
      (candidate) => candidate.artifact.slug === slug
    )
    if (entry) {
      const revision = createHash('sha256')
        .update(entry.revision.bodyMarkdown)
        .digest('hex')
      const key = `${slug}@${revision}`
      const seen = sessionKey
        ? (delivered.get(sessionKey)?.cards ?? new Set<string>())
        : null
      if (seen?.has(key) && sessionKey) {
        delivered.set(sessionKey, {
          cards: seen,
          expiresAt: now + 4 * 60 * 60 * 1000,
        })
        continue
      }
      if (seen && sessionKey) {
        seen.add(key)
        delivered.set(sessionKey, {
          cards: seen,
          expiresAt: now + 4 * 60 * 60 * 1000,
        })
      }
      fresh.push({
        slug,
        name: entry.artifact.name,
        body: entry.revision.bodyMarkdown,
      })
    }
  }
  return fresh
}

export function formatCardDelivery(cards: DeliveredCard[]): string {
  return cards.map((card) => `\nGuide [${card.slug}]: ${card.body}`).join('\n')
}

export function withFirstUseCards(text: string, tool: string): string {
  const cards = takeUndeliveredCards(tool)
  if (cards.length === 0) return text
  return `${text}${formatCardDelivery(cards)}`
}
