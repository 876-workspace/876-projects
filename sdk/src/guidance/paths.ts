const normalize = (value: string) =>
  value.replaceAll('\\', '/').replace(/^(?:\.?\/)+/, '')

const escapeLiteral = (char: string) =>
  char.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')

/** Convert a workspace glob to a RegExp. Supports `**` (any depth, including none), `*` (within one segment), `?` (one char, not `/`). Other characters are literal. */
export function guidanceGlobToRegExp(glob: string): RegExp {
  const source = normalize(glob)
  let pattern = ''
  let index = 0
  if (source.startsWith('**/')) {
    pattern += '(?:.*/)?'
    index = 3
  }
  while (index < source.length) {
    const rest = source.slice(index)
    if (rest.startsWith('/**/')) {
      pattern += '(?:/|/.*/)'
      index += 4
    } else if (rest === '/**') {
      pattern += '(?:/.*)?'
      index += 3
    } else if (rest.startsWith('**')) {
      pattern += '.*'
      index += 2
    } else if (rest[0] === '*') {
      pattern += '[^/]*'
      index += 1
    } else if (rest[0] === '?') {
      pattern += '[^/]'
      index += 1
    } else {
      pattern += escapeLiteral(rest[0]!)
      index += 1
    }
  }
  return new RegExp(`^${pattern}$`)
}

/** True when any path matches any pattern. Paths and patterns are normalized: backslashes → '/', leading './' and leading '/' removed. */
export function matchesGuidancePath(
  patterns: readonly string[],
  paths: readonly string[]
): boolean {
  const expressions = patterns.map(guidanceGlobToRegExp)
  return paths
    .map(normalize)
    .some((path) => expressions.some((expression) => expression.test(path)))
}
