import { z } from 'zod'

/**
 * Magic-word grammar for linking GitHub work to Issues. Parsing runs at webhook
 * receipt so only `{identifier, tier, source}` is ever stored, never raw text.
 * The grammar is documented in the 876 Projects docs (github-magic-words).
 */

export const REFERENCE_TIERS = [
  'closing',
  'non-closing',
  'relation',
  'skip',
] as const
export type ReferenceTier = (typeof REFERENCE_TIERS)[number]

/**
 * `-keyword` sources come from an explicit magic word; the others are bare
 * identifiers. Explicit words always outrank bare identifiers.
 */
export const REFERENCE_SOURCES = [
  'manual',
  'generated-branch',
  'branch',
  'title',
  'title-keyword',
  'body-keyword',
  'body',
  'commit-keyword',
] as const
export type ReferenceSource = (typeof REFERENCE_SOURCES)[number]

export type DevelopmentReference = {
  /** Upper-case candidate. Ownership is checked later against tenant keys. */
  identifier: string
  tier: ReferenceTier
  source: ReferenceSource
}

export const CLOSING_WORDS = [
  'close',
  'closes',
  'closed',
  'closing',
  'fix',
  'fixes',
  'fixed',
  'fixing',
  'resolve',
  'resolves',
  'resolved',
  'resolving',
  'complete',
  'completes',
  'completed',
  'completing',
  'implement',
  'implements',
  'implemented',
  'implementing',
] as const
export const NON_CLOSING_WORDS = [
  'ref',
  'refs',
  'references',
  'part of',
  'contributes to',
  'toward',
  'towards',
] as const
export const RELATION_WORDS = ['relates to', 'related to'] as const
export const SKIP_WORDS = ['skip', 'ignore'] as const

/** Per object cap so untrusted text cannot fan out into unbounded lookups. */
export const MAX_REFERENCES_PER_OBJECT = 20
const MAX_TEXT_LENGTH = 65_536
const MAX_IDENTIFIER_LENGTH = 40
const MAX_STORED_REFERENCES = MAX_REFERENCES_PER_OBJECT * 2

const ID = '[A-Za-z][A-Za-z0-9]{1,15}-[1-9][0-9]*'
const ID_PATTERN = new RegExp(`\\b${ID}\\b`, 'g')

const tierOfWord = new Map<string, ReferenceTier>([
  ...CLOSING_WORDS.map((word) => [word, 'closing'] as const),
  ...NON_CLOSING_WORDS.map((word) => [word, 'non-closing'] as const),
  ...RELATION_WORDS.map((word) => [word, 'relation'] as const),
  ...SKIP_WORDS.map((word) => [word, 'skip'] as const),
])

const phrase = (word: string) => word.replace(' ', '\\s+')
// Longest first so "contributes to" is never cut short by a shorter word.
const WORDS = [...tierOfWord.keys()]
  .sort((a, b) => b.length - a.length)
  .map(phrase)
  .join('|')
// Words may be followed by a colon; identifiers join with commas, "and", "&"
// or plain whitespace.
const KEYWORD = new RegExp(
  `(?<![A-Za-z0-9_-])(${WORDS})(?![A-Za-z0-9_])\\s*:?\\s+((?:${ID})(?:(?:\\s*,\\s*|\\s+and\\s+|\\s*&\\s*|\\s+)(?:${ID}))*)(?![A-Za-z0-9_-])`,
  'gi'
)

/**
 * Removes text that must never create links: fenced code, inline code,
 * blockquotes (including quoted replies) and HTML comments (hidden markers).
 */
export function stripNonLinkingText(text: string): string {
  const lines = text.slice(0, MAX_TEXT_LENGTH).split(/\r?\n/)
  const kept: string[] = []
  let fence: string | null = null
  for (const line of lines) {
    const marker = /^\s{0,3}(`{3,}|~{3,})/.exec(line)?.[1]
    if (fence) {
      if (marker && marker[0] === fence[0] && marker.length >= fence.length)
        fence = null
      continue
    }
    if (marker) {
      fence = marker
      continue
    }
    if (/^\s{0,3}>/.test(line)) continue
    kept.push(line)
  }
  return kept
    .join('\n')
    .replace(/<!--[\s\S]*?(?:-->|$)/g, ' ')
    .replace(/(`+)[\s\S]*?\1/g, ' ')
}

function* identifiersIn(text: string) {
  for (const match of text.matchAll(ID_PATTERN)) yield match[0].toUpperCase()
}

/** Explicit magic words only: every identifier after a word takes that word's tier. */
export function parseMagicWords(
  text: string | null | undefined,
  source: Extract<
    ReferenceSource,
    'title-keyword' | 'body-keyword' | 'commit-keyword'
  >
): DevelopmentReference[] {
  if (!text) return []
  const clean = stripNonLinkingText(text)
  const found: DevelopmentReference[] = []
  for (const match of clean.matchAll(KEYWORD)) {
    const tier = tierOfWord.get(match[1]!.toLowerCase().replace(/\s+/g, ' '))
    if (!tier) continue
    for (const identifier of identifiersIn(match[2]!))
      found.push({ identifier, tier, source })
    if (found.length >= MAX_REFERENCES_PER_OBJECT * 2) break
  }
  return found
}

function bare(
  text: string | null | undefined,
  tier: ReferenceTier,
  source: ReferenceSource
): DevelopmentReference[] {
  if (!text) return []
  const found: DevelopmentReference[] = []
  for (const identifier of identifiersIn(stripNonLinkingText(text)))
    found.push({ identifier, tier, source })
  return found
}

/** Branch names are not markdown: no stripping, identifier match is case-insensitive. */
export function referencesFromBranch(
  branch: string | null | undefined,
  source: 'branch' | 'generated-branch' = 'branch'
): DevelopmentReference[] {
  if (!branch) return []
  return [...identifiersIn(branch.slice(0, 255))].map((identifier) => ({
    identifier,
    tier: 'closing' as const,
    source,
  }))
}

export function referencesFromTitle(
  title: string | null | undefined
): DevelopmentReference[] {
  return [
    ...parseMagicWords(title, 'title-keyword'),
    ...bare(title, 'closing', 'title'),
  ]
}

/**
 * Stored references must always satisfy `referencesSchema`, or the processor
 * would reject the receipt forever. Over-long identifiers are dropped and the
 * list is cut at the cap, so explicit words (listed first) are kept.
 */
export function boundReferences(
  references: readonly DevelopmentReference[]
): DevelopmentReference[] {
  return references
    .filter((entry) => entry.identifier.length <= MAX_IDENTIFIER_LENGTH)
    .slice(0, MAX_STORED_REFERENCES)
}

export function referencesFromBody(
  body: string | null | undefined
): DevelopmentReference[] {
  return boundReferences([
    ...parseMagicWords(body, 'body-keyword'),
    ...bare(body, 'relation', 'body'),
  ])
}

/** Commits link only with an explicit magic word. */
export function referencesFromCommit(
  message: string | null | undefined
): DevelopmentReference[] {
  return boundReferences(parseMagicWords(message, 'commit-keyword'))
}

const TIER_RANK: Record<ReferenceTier, number> = {
  skip: 4,
  closing: 3,
  'non-closing': 2,
  relation: 1,
}
// Resolver order: manual, 876-generated branch, branch, title, words in the
// body, bare identifiers in the body, commit words.
const SOURCE_ORDER: ReferenceSource[] = [
  'manual',
  'generated-branch',
  'branch',
  'title',
  'title-keyword',
  'body-keyword',
  'body',
  'commit-keyword',
]
const isExplicit = (source: ReferenceSource) => source.endsWith('-keyword')

/**
 * One result per identifier. A skip wins over everything. Otherwise explicit
 * words outrank bare identifiers (a "Part of PROJ-1" line keeps a branch named
 * proj-1 from closing it), and the strongest tier wins within a group.
 */
export function combineReferences(
  references: readonly DevelopmentReference[]
): DevelopmentReference[] {
  const grouped = new Map<string, DevelopmentReference[]>()
  for (const reference of references) {
    const list = grouped.get(reference.identifier) ?? []
    list.push(reference)
    grouped.set(reference.identifier, list)
  }
  const result: DevelopmentReference[] = []
  for (const [identifier, list] of grouped) {
    const skip = list.find((reference) => reference.tier === 'skip')
    if (skip) {
      result.push({ identifier, tier: 'skip', source: skip.source })
    } else {
      const manual = list.find((reference) => reference.source === 'manual')
      const explicit = list.filter((reference) => isExplicit(reference.source))
      const pool = manual ? [manual] : explicit.length ? explicit : list
      const best = [...pool].sort(
        (a, b) =>
          TIER_RANK[b.tier] - TIER_RANK[a.tier] ||
          SOURCE_ORDER.indexOf(a.source) - SOURCE_ORDER.indexOf(b.source)
      )[0]!
      result.push({ identifier, tier: best.tier, source: best.source })
    }
    if (result.length >= MAX_REFERENCES_PER_OBJECT) break
  }
  return result
}

const reference = (value: unknown): value is DevelopmentReference =>
  typeof value === 'object' &&
  value !== null &&
  typeof (value as DevelopmentReference).identifier === 'string' &&
  (REFERENCE_TIERS as readonly string[]).includes(
    (value as DevelopmentReference).tier
  ) &&
  (REFERENCE_SOURCES as readonly string[]).includes(
    (value as DevelopmentReference).source
  )
export const isDevelopmentReference = reference

/** Stored shape of a parsed reference in queued receipts. */
export const developmentReferenceSchema = z.object({
  identifier: z.string().min(3).max(MAX_IDENTIFIER_LENGTH),
  tier: z.enum(REFERENCE_TIERS),
  source: z.enum(REFERENCE_SOURCES),
})
export const referencesSchema = z
  .array(developmentReferenceSchema)
  .max(MAX_STORED_REFERENCES)
