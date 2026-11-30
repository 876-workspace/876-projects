/**
 * Path scopes are glob lists. Two scopes overlap when any glob of one can
 * match a path the other can match. Globs are compared by their literal
 * directory prefix (the segments before the first wildcard segment), which
 * errs toward reporting an overlap: a wildcard at the repository root
 * overlaps everything. An empty scope overlaps nothing.
 */
const WILDCARD = /[*?[\]{}!()]/

function literalPrefix(glob: string): string[] {
  const segments = glob
    .trim()
    .replace(/^\.\//, '')
    .replace(/^\/+/, '')
    .split('/')
    .filter(Boolean)
  const prefix: string[] = []
  for (const segment of segments) {
    if (WILDCARD.test(segment)) break
    prefix.push(segment)
  }
  return prefix
}

function isAncestorOrEqual(ancestor: string[], path: string[]): boolean {
  return (
    ancestor.length <= path.length &&
    ancestor.every((segment, index) => path[index] === segment)
  )
}

export function scopesOverlap(
  left: readonly string[],
  right: readonly string[]
): boolean {
  const rightPrefixes = right.filter((glob) => glob.trim()).map(literalPrefix)
  return left
    .filter((glob) => glob.trim())
    .map(literalPrefix)
    .some((a) =>
      rightPrefixes.some(
        (b) => isAncestorOrEqual(a, b) || isAncestorOrEqual(b, a)
      )
    )
}
