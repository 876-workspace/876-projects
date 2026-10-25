/** Candidate issue identifiers from trusted webhook text; ownership is checked separately. */
export function extractIssueIdentifiers(...texts: Array<string | null | undefined>): string[] {
  const found = new Set<string>()
  for (const text of texts) {
    if (!text) continue
    for (const match of text.matchAll(/\b[A-Za-z][A-Za-z0-9]{1,15}-[1-9][0-9]*\b/g)) {
      found.add(match[0].toUpperCase())
      if (found.size >= 20) return [...found]
    }
  }
  return [...found]
}
