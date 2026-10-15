import { systemGuidanceSeed } from '@876/projects/guidance'

/**
 * 876 Projects Work Structure v3 — server-driven guide cards.
 *
 * Each detailed card is delivered inside the first relevant tool response
 * in the session, then referenced by name only. Delivery state is held
 * in-process; long-lived stdio servers scope this to the session.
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
  github_issue_publish: ['projects/pr-lifecycle'],
  github_issue_update: ['projects/pr-lifecycle'],
}

const delivered = new Set<string>()

/** Forget delivered cards (tests and session teardown). */
export function clearDeliveredCards(): void {
  delivered.clear()
}

export type DeliveredCard = { slug: string; name: string; body: string }

/**
 * Returns card bodies for `tool` that this session has not seen yet,
 * marking them delivered. Later calls return an empty array.
 */
export function takeUndeliveredCards(tool: string): DeliveredCard[] {
  const slugs = TOOL_TO_CARDS[tool] ?? []
  const fresh: DeliveredCard[] = []
  for (const slug of slugs) {
    if (delivered.has(slug)) continue
    delivered.add(slug)
    const entry = systemGuidanceSeed.find(
      (candidate) => candidate.artifact.slug === slug
    )
    if (entry)
      fresh.push({
        slug,
        name: entry.artifact.name,
        body: entry.revision.bodyMarkdown,
      })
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
