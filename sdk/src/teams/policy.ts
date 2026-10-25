/** Guidance overrides by specificity; security capabilities only narrow. */
export function resolveGuidance(
  scopes: readonly Readonly<Record<string, string>>[]
): Record<string, string> {
  return Object.assign({}, ...scopes)
}
export function resolveAgentPolicy(
  scopes: readonly { allow?: readonly string[]; deny?: readonly string[] }[]
): string[] {
  if (!scopes.length || !scopes[0].allow) return []
  let allowed = new Set(scopes[0].allow)
  for (const scope of scopes) {
    if (scope.allow)
      allowed = new Set([...allowed].filter((k) => scope.allow!.includes(k)))
    for (const key of scope.deny ?? []) allowed.delete(key)
  }
  return [...allowed].sort()
}
