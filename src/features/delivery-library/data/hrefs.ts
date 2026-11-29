export function orgPageHref(
  moduleKey: string,
  path: readonly string[] = []
): string {
  const segments = path.filter(Boolean).map((segment) => encodeURIComponent(segment))
  return segments.length > 0
    ? `/x/${encodeURIComponent(moduleKey)}/${segments.join('/')}`
    : `/x/${encodeURIComponent(moduleKey)}`
}
