/**
 * Pure scope-overlap detection for Brief scopePaths. Overlap is advisory only:
 * it errs towards reporting a possible overlap and never blocks a write.
 */

const GLOB_CHARS = /[*?[\]{}!()]/

type ParsedSpec = {
  /** Normalised spec used for display and exact comparison. */
  normalized: string
  /** Segments before the first segment holding a glob character. */
  prefix: string[]
  /** True when the spec has glob characters left after normalisation. */
  hasGlob: boolean
}

export function normalizeScopePath(spec: string): string {
  let value = spec.trim().replace(/\\/g, '/')
  value = value.replace(/\/{2,}/g, '/')
  while (value.startsWith('./')) value = value.slice(2)
  if (value === '.') value = ''
  value = value.replace(/^\/+/, '')
  // A trailing slash or /** means the whole directory.
  for (;;) {
    if (value.endsWith('/**')) value = value.slice(0, -3)
    else if (value === '**') value = ''
    else if (value.endsWith('/')) value = value.slice(0, -1)
    else break
  }
  return value
}

function parseSpec(spec: string): ParsedSpec {
  const normalized = normalizeScopePath(spec)
  const segments = normalized === '' ? [] : normalized.split('/')
  const firstGlob = segments.findIndex((segment) => GLOB_CHARS.test(segment))
  return {
    normalized,
    prefix: firstGlob === -1 ? segments : segments.slice(0, firstGlob),
    hasGlob: firstGlob !== -1,
  }
}

function isSegmentPrefix(outer: string[], inner: string[]): boolean {
  return (
    outer.length <= inner.length &&
    outer.every((segment, index) => segment === inner[index])
  )
}

/** Whether two path specs possibly cover a common file. */
export function scopePathsOverlap(a: string, b: string): boolean {
  const left = parseSpec(a)
  const right = parseSpec(b)
  if (left.normalized === right.normalized) return true
  return (
    isSegmentPrefix(left.prefix, right.prefix) ||
    isSegmentPrefix(right.prefix, left.prefix)
  )
}

/** A forbidden entry only excuses a path it is known to contain. */
function forbiddenCovers(forbidden: ParsedSpec, path: ParsedSpec): boolean {
  if (forbidden.normalized === path.normalized) return true
  return !forbidden.hasGlob && isSegmentPrefix(forbidden.prefix, path.prefix)
}

export type ScopeSpec = {
  scopePaths: readonly string[]
  forbiddenPaths: readonly string[]
}

/**
 * Paths where two briefs' scopes overlap, reported as the narrower spec of
 * each overlapping pair, in the first brief's order, de-duplicated. Paths
 * covered by either brief's forbiddenPaths are not counted.
 */
export function findScopeOverlaps(a: ScopeSpec, b: ScopeSpec): string[] {
  const forbidden = [...a.forbiddenPaths, ...b.forbiddenPaths].map(parseSpec)
  const found: string[] = []
  for (const rawA of a.scopePaths) {
    const left = parseSpec(rawA)
    for (const rawB of b.scopePaths) {
      const right = parseSpec(rawB)
      if (!scopePathsOverlap(rawA, rawB)) continue
      const narrower = right.prefix.length > left.prefix.length ? right : left
      if (forbidden.some((entry) => forbiddenCovers(entry, narrower))) continue
      const display = narrower.normalized === '' ? '.' : narrower.normalized
      if (!found.includes(display)) found.push(display)
    }
  }
  return found
}

export const MAX_OVERLAP_WARNINGS = 10
export const MAX_OVERLAP_PATHS = 5
const MAX_PATH_LENGTH = 200

export type ScopeOverlapWarning = {
  briefId: string
  briefKey: string
  title: string
  phaseNumber?: number
  paths: string[]
}

export type OverlapCandidate = ScopeSpec & {
  id: string
  key: string
  title: string
  phaseNumber?: number | null
}

export function buildScopeOverlapWarnings(
  subject: ScopeSpec,
  others: readonly OverlapCandidate[]
): ScopeOverlapWarning[] {
  const warnings: ScopeOverlapWarning[] = []
  for (const other of others) {
    const paths = findScopeOverlaps(subject, other)
    if (paths.length === 0) continue
    warnings.push({
      briefId: other.id,
      briefKey: other.key,
      title: other.title.slice(0, 200),
      ...(other.phaseNumber != null ? { phaseNumber: other.phaseNumber } : {}),
      paths: paths
        .slice(0, MAX_OVERLAP_PATHS)
        .map((path) =>
          path.length > MAX_PATH_LENGTH
            ? `${path.slice(0, MAX_PATH_LENGTH)}…`
            : path
        ),
    })
    if (warnings.length >= MAX_OVERLAP_WARNINGS) break
  }
  return warnings
}

/** Not draft, finished or closed. */
export function isActiveBrief(brief: {
  status: string
  closedAt: bigint | number | null
}): boolean {
  return (
    brief.closedAt == null &&
    !['draft', 'completed', 'failed'].includes(brief.status)
  )
}

/**
 * Every Brief in the same family as the seeds: each seed, its ancestors and
 * every descendant of those ancestors, from parent edges. Siblings and
 * grandchildren are one family, so splitting a Brief never warns against its
 * own pieces.
 */
export function collectBriefFamilyIds(
  edges: readonly { id: string; parentBriefId: string | null }[],
  seedIds: readonly string[]
): Set<string> {
  const parentOf = new Map(edges.map((e) => [e.id, e.parentBriefId]))
  const childrenOf = new Map<string, string[]>()
  for (const edge of edges) {
    if (!edge.parentBriefId) continue
    const list = childrenOf.get(edge.parentBriefId) ?? []
    list.push(edge.id)
    childrenOf.set(edge.parentBriefId, list)
  }
  const result = new Set<string>()
  for (const seed of seedIds) {
    for (
      let id: string | null | undefined = seed;
      id && !result.has(id);
      id = parentOf.get(id)
    )
      result.add(id)
  }
  const queue = [...result]
  while (queue.length) {
    for (const child of childrenOf.get(queue.pop() as string) ?? [])
      if (!result.has(child)) {
        result.add(child)
        queue.push(child)
      }
  }
  return result
}
