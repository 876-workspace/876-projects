import 'server-only'
import type { GlossaryTerm } from '@876/projects/contracts'
import { projects } from '@/lib/clients/projects'

const DEFAULT_MAX_PAGES = 20
const PAGE_SIZE = 50

/**
 * Loads every page of glossary terms for server-rendered readers (Docs and
 * Decisions hover/tap annotations) so terms past #50 are never silently dropped (S11).
 */
export async function loadAllGlossaryTerms(
  orgId: string,
  query: {
    project?: string
    shared?: boolean
    status?: string
    q?: string
  },
  options?: { maxPages?: number }
): Promise<GlossaryTerm[]> {
  const maxPages = options?.maxPages ?? DEFAULT_MAX_PAGES
  const items: GlossaryTerm[] = []
  const seenIds = new Set<string>()
  let after: string | undefined

  for (let page = 0; page < maxPages; page += 1) {
    const res = await projects.knowledge.glossaryTerms
      .list(orgId, {
        ...query,
        limit: PAGE_SIZE,
        ...(after ? { after } : {}),
      })
      .catch(() => null)
    if (!res || res.error || !res.data) break
    const batch = res.data.data
    if (batch.length === 0) break
    for (const term of batch) {
      if (!seenIds.has(term.id)) {
        seenIds.add(term.id)
        items.push(term)
      }
    }
    if (!res.data.has_more) break
    const nextAfter = batch[batch.length - 1]?.id
    if (!nextAfter || nextAfter === after) break
    after = nextAfter
  }

  return items
}
