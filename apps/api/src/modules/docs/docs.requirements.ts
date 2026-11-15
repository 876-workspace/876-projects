import {
  DOCS_DEPTHS,
  missingDocsFields,
  type DocsDepth,
  type DocsRequirement,
  type DocsUnitKind,
} from '@876/projects/contracts'

export type RequirementStatus = 'open' | 'satisfied' | 'no-impact'
export type RequirementState = 'missing' | 'stub' | 'stale' | 'incomplete' | 'ok'
export type EvaluatedRequirement = DocsRequirement & {
  status: RequirementStatus
  state?: RequirementState
  missingFields?: string[]
  reason?: string
}
export interface RequirementPage {
  unitKey: string | null
  unitKind: string | null
  unitStatus: string | null
  anchoredPaths: ReadonlySet<string>
  fields?: Record<string, unknown>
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

const matchesRequirement = (
  page: RequirementPage,
  req: DocsRequirement,
  isFresh: (page: RequirementPage, path: string) => boolean
) =>
  usable(page) &&
  ((page.unitKey === req.suggestedUnitKey &&
    req.paths.every((p) => !page.anchoredPaths.has(p) || isFresh(page, p))) ||
    (page.unitKind === req.kind &&
      req.paths.some((p) => page.anchoredPaths.has(p) && isFresh(page, p))))

/**
 * Satisfied: a usable page with the requirement's unit key, or a usable page
 * of the same kind anchored to one of its paths, whose required fields at
 * `depth` are all filled. `isFresh` reports whether the page still reflects the
 * current content of an anchored path.
 */
export function evaluateRequirements(
  requirements: readonly DocsRequirement[],
  pages: readonly RequirementPage[],
  isFresh: (page: RequirementPage, path: string) => boolean,
  resolutionsOrDepth: ReadonlyMap<string, string> | DocsDepth = new Map(),
  depthArg: DocsDepth = 'standard'
): EvaluatedRequirement[] {
  const isDepthFourthArg =
    typeof resolutionsOrDepth === 'string' &&
    (DOCS_DEPTHS as readonly string[]).includes(resolutionsOrDepth)
  const resolutions: ReadonlyMap<string, string> = isDepthFourthArg
    ? new Map()
    : (resolutionsOrDepth as ReadonlyMap<string, string>)
  const depth: DocsDepth = isDepthFourthArg
    ? (resolutionsOrDepth as DocsDepth)
    : depthArg

  return requirements.map((req) => {
    const candidates = pages.filter((page) =>
      matchesRequirement(page, req, isFresh)
    )
    let incompleteFields: string[] | undefined
    for (const page of candidates) {
      const kind = (page.unitKind ?? req.kind) as DocsUnitKind
      const missing = missingDocsFields(kind, page.fields ?? {}, depth)
      if (missing.length === 0) {
        return { ...req, status: 'satisfied' as const }
      }
      incompleteFields ??= missing
    }
    const reason = req.tier === 'contract' ? undefined : resolutions.get(req.id)
    if (reason !== undefined) {
      return { ...req, status: 'no-impact' as const, reason }
    }
    if (incompleteFields && incompleteFields.length > 0) {
      return {
        ...req,
        status: 'open' as const,
        state: 'incomplete' as const,
        missingFields: incompleteFields,
      }
    }
    return { ...req, status: 'open' as const }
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
    behaviourUnresolved: open
      .filter((r) => r.tier === 'behaviour' && !r.reason)
      .map((r) => r.id),
    oldestObservedAt: open.some((r) => r.tier !== 'informational')
      ? observedAt
      : null,
  }
}
