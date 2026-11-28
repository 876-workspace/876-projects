export type GlossaryTermEntry = {
  id: string
  term: string
  definition: string
  context: string
  avoid: readonly string[]
  projectId: string | null
  status: string
  source: 'git' | 'manual'
  sourcePath?: string | null
  sourceState?: 'current' | 'changed' | 'missing' | 'conflict' | null
}

export type GlossarySegment =
  | { kind: 'text'; value: string }
  | { kind: 'term'; value: string; entry: GlossaryTermEntry }

export function glossaryTermAnchorId(term: string, context = ''): string {
  const slug = [term, context]
    .filter((part) => part.trim().length > 0)
    .join('-')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return `term-${slug || 'entry'}`
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function isWordChar(ch: string | undefined): boolean {
  return Boolean(ch && /[A-Za-z0-9_]/.test(ch))
}

/**
 * Splits prose into plain text and glossary term matches.
 * Longest term wins at any position; each term is matched at most once per
 * `seen` set so documentation stays easy to scan.
 */
export function matchGlossaryTerms(
  text: string,
  terms: readonly GlossaryTermEntry[],
  seen: Set<string> = new Set()
): GlossarySegment[] {
  if (!text || terms.length === 0) {
    return text ? [{ kind: 'text', value: text }] : []
  }

  const active = terms
    .filter(
      (entry) =>
        entry.status !== 'retired' &&
        entry.term.trim().length >= 2 &&
        !seen.has(entry.term.trim().toLowerCase())
    )
    .sort((a, b) => b.term.trim().length - a.term.trim().length)

  if (active.length === 0) {
    return [{ kind: 'text', value: text }]
  }

  const byLower = new Map<string, GlossaryTermEntry>()
  const patterns: string[] = []
  for (const entry of active) {
    const key = entry.term.trim().toLowerCase()
    if (byLower.has(key)) continue
    byLower.set(key, entry)
    patterns.push(escapeRegExp(entry.term.trim()))
  }

  const regex = new RegExp(`(${patterns.join('|')})`, 'gi')
  const segments: GlossarySegment[] = []
  let lastIndex = 0
  let match: RegExpExecArray | null

  while ((match = regex.exec(text)) !== null) {
    const start = match.index
    const matchedText = match[0]!
    const end = start + matchedText.length
    const prev = start > 0 ? text[start - 1] : undefined
    const next = end < text.length ? text[end] : undefined

    if (isWordChar(prev) || isWordChar(next)) continue

    const key = matchedText.toLowerCase()
    if (seen.has(key)) continue

    const entry = byLower.get(key)
    if (!entry) continue

    seen.add(key)
    if (start > lastIndex) {
      segments.push({ kind: 'text', value: text.slice(lastIndex, start) })
    }
    segments.push({ kind: 'term', value: matchedText, entry })
    lastIndex = end
  }

  if (lastIndex === 0) {
    return [{ kind: 'text', value: text }]
  }
  if (lastIndex < text.length) {
    segments.push({ kind: 'text', value: text.slice(lastIndex) })
  }
  return segments
}
