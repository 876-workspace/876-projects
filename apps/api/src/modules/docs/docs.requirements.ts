import type { DocsRequirement } from '@876/projects/contracts'

export type RequirementStatus = 'open' | 'satisfied' | 'no-impact'
export type EvaluatedRequirement = DocsRequirement & {
  status: RequirementStatus
  reason?: string
}
export interface RequirementPage {
  unitKey: string | null
  unitKind: string | null
  unitStatus: string | null
  anchoredPaths: ReadonlySet<string>
}

export function anchoredPathSet(anchors: unknown): Set<string> {
  const out = new Set<string>()
  if (Array.isArray(anchors))
    for (const a of anchors)
      if (
        typeof a === 'object' &&
        a !== null &&
        'path' in a &&
        typeof a.path === 'string'
      )
        out.add(a.path)
  return out
}

const usable = (page: RequirementPage) =>
  page.unitStatus !== 'stub' && page.unitStatus !== 'stale'

/**
 * Satisfied: a usable page with the requirement's unit key, or a usable page
 * of the same kind anchored to one of its paths. `isFresh` reports whether the
 * page still reflects the current content of an anchored path.
 */
export function evaluateRequirements(
  requirements: readonly DocsRequirement[],
  pages: readonly RequirementPage[],
  isFresh: (page: RequirementPage, path: string) => boolean,
  resolutions: ReadonlyMap<string, string> = new Map()
): EvaluatedRequirement[] {
  return requirements.map((req) => {
    const satisfied = pages.some(
      (page) =>
        usable(page) &&
        ((page.unitKey === req.suggestedUnitKey &&
          req.paths.every(
            (p) => !page.anchoredPaths.has(p) || isFresh(page, p)
          )) ||
          (page.unitKind === req.kind &&
            req.paths.some(
              (p) => page.anchoredPaths.has(p) && isFresh(page, p)
            )))
    )
    if (satisfied) return { ...req, status: 'satisfied' as const }
    const reason = req.tier === 'contract' ? undefined : resolutions.get(req.id)
    return reason !== undefined
      ? { ...req, status: 'no-impact' as const, reason }
      : { ...req, status: 'open' as const }
  })
}

export function docsDebtOf(
  requirements: readonly EvaluatedRequirement[],
  observedAt: number | null
) {
  const open = requirements.filter((r) => r.status === 'open')
  const ids = (tier: string) =>
    open.filter((r) => r.tier === tier).map((r) => r.id)
  return {
    contract: ids('contract'),
    behaviour: ids('behaviour'),
    oldestObservedAt: open.some((r) => r.tier !== 'informational')
      ? observedAt
      : null,
  }
}
