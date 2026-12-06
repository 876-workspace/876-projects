import { resolveCanonicalReasoningEffort } from '../ai-runtime.js'

export type ParsedCatalogQuery = {
  terms: string[]
  effort: string | null
  normalized: string
}

export function parseCatalogQuery(q: string): ParsedCatalogQuery {
  const tokens = q
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter((token) => token.length > 0)

  let effort: string | null = null
  if (tokens.length > 0) {
    const last = tokens[tokens.length - 1]
    const resolved = resolveCanonicalReasoningEffort(last).canonical
    if (resolved !== null) {
      effort = resolved
      tokens.pop()
    }
  }

  const terms = tokens.map((token) => token.replace(/[._]/g, '-'))
  const normalized = terms.join('-')

  return { terms, effort, normalized }
}
