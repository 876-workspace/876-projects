export type ReleaseNotesWarningCode =
  | 'notes/claims-shipped'
  | 'notes/internal-reference'
  | 'notes/no-entry'
  | 'notes/vague-entry'

export type ReleaseNotesWarning = {
  view: string
  locale?: string
  code: ReleaseNotesWarningCode
  message: string
}

export type ValidatorChangeEntry = {
  id: string
  summary: string
  category?: string
  userVisible?: boolean
  breaking?: boolean
  migration?: string | null
  issueIdentifier?: string | null
  issueTitle?: string | null
  issueSummary?: string | null
}

const VAGUE_WORDS = new Set([
  'a',
  'an',
  'and',
  'bug',
  'bugs',
  'change',
  'changes',
  'changed',
  'clean',
  'cleanup',
  'code',
  'fix',
  'fixed',
  'fixes',
  'for',
  'format',
  'formatting',
  'general',
  'improvement',
  'improvements',
  'in',
  'lint',
  'minor',
  'misc',
  'miscellaneous',
  'of',
  'on',
  'or',
  'refactor',
  'refactored',
  'refactoring',
  'small',
  'some',
  'stuff',
  'task',
  'tasks',
  'the',
  'to',
  'tweak',
  'tweaks',
  'typo',
  'typos',
  'update',
  'updated',
  'updates',
  'various',
  'wip',
  'with',
  'work',
])

const ISSUE_KEY_ALLOWLIST = new Set([
  'BASE-64',
  'ES-6',
  'ES-2022',
  'HTTP-2',
  'ISO-8601',
  'SHA-1',
  'SHA-256',
  'SHA-512',
  'TLS-1',
  'UTF-8',
  'UTF-16',
])

const BULLET_STOP_WORDS = new Set([
  'about',
  'after',
  'all',
  'also',
  'and',
  'are',
  'been',
  'before',
  'between',
  'both',
  'breaking',
  'bug',
  'bugs',
  'but',
  'can',
  'change',
  'changed',
  'changes',
  'could',
  'does',
  'each',
  'for',
  'from',
  'fix',
  'fixed',
  'fixes',
  'have',
  'improve',
  'improved',
  'improvements',
  'into',
  'issue',
  'issues',
  'make',
  'more',
  'new',
  'none',
  'not',
  'now',
  'our',
  'out',
  'over',
  'release',
  'should',
  'some',
  'such',
  'than',
  'that',
  'the',
  'their',
  'them',
  'then',
  'there',
  'these',
  'this',
  'those',
  'through',
  'under',
  'update',
  'updated',
  'updates',
  'use',
  'used',
  'user',
  'users',
  'using',
  'was',
  'were',
  'what',
  'when',
  'where',
  'which',
  'while',
  'will',
  'with',
  'you',
  'your',
])

const PUBLIC_VIEWS = new Set(['public', 'upgrade', 'store'])
const RELEASE_VIEWS = new Set([
  'changelog',
  'internal',
  'public',
  'upgrade',
  'store',
])

const CLAIMS_SHIPPED_RE = /\b(?:live|shipped|released)\b/i
const ISSUE_KEY_RE = /\b([A-Z][A-Z0-9]{1,9}-\d+)\b/g
const KNOWN_FOLDER_PATH_RE =
  /(?:^|[\s(`'"\[])((?:[A-Za-z0-9_.-]+\/)*(?:apps|src|packages|sdk|cli|mcp|docs|plans|tests?|lib|components|modules|services|routes|pages|app|api|server|client|prisma|scripts|config|\.agents)\/[A-Za-z0-9_./-]+)/g
const FILE_EXT_PATH_RE =
  /(?:^|[\s(`'"\[])((?:[A-Za-z0-9_.-]+\/)+[A-Za-z0-9_.-]+\.(?:ts|tsx|js|jsx|mjs|cjs|py|go|rs|java|kt|swift|rb|php|sql|prisma|json|yaml|yml|toml|md|css|scss|html|sh))\b/g

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function tokenizeWords(text: string): string[] {
  return (text.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter(
    (word) => word.length > 0
  )
}

function significantTerms(text: string): Set<string> {
  const terms = new Set<string>()
  for (const token of tokenizeWords(text)) {
    if (token.length < 3 || BULLET_STOP_WORDS.has(token)) continue
    terms.add(token)
    if (token.length >= 5) {
      terms.add(token.slice(0, 4))
    }
  }
  return terms
}

export function validateChangeEntrySummary(
  summary: string
): ReleaseNotesWarning[] {
  const trimmed = summary.trim()
  const tokens = tokenizeWords(trimmed)
  const hasSpecificWord = tokens.some((token) => !VAGUE_WORDS.has(token))
  if (trimmed.length < 10 || !hasSpecificWord) {
    return [
      {
        view: 'change-entry',
        code: 'notes/vague-entry',
        message: `Change entry '${summary}' is too vague for readers. Say what changed for the user.`,
      },
    ]
  }
  return []
}

export function claimsShippedWarning(
  text: string,
  context: { view: string; locale?: string; unitName: string; version: string }
): ReleaseNotesWarning | null {
  if (!text.trim() || !CLAIMS_SHIPPED_RE.test(text)) return null
  return {
    view: context.view,
    ...(context.locale ? { locale: context.locale } : {}),
    code: 'notes/claims-shipped',
    message: `This text says it is live, but ${context.unitName} ${context.version} has no succeeded production deployment. Write 'in this release' instead.`,
  }
}

export function findInternalReferences(
  text: string,
  nonPublicEntityKeys: readonly string[]
): string[] {
  if (!text.trim()) return []
  const matches: string[] = []
  const seen = new Set<string>()
  const push = (match: string) => {
    if (!match || seen.has(match)) return
    seen.add(match)
    matches.push(match)
  }

  const withoutUrls = text.replace(/https?:\/\/\S+/gi, ' ')
  for (const match of withoutUrls.matchAll(ISSUE_KEY_RE)) {
    const token = match[1]
    if (token && !ISSUE_KEY_ALLOWLIST.has(token)) push(token)
  }
  for (const match of withoutUrls.matchAll(KNOWN_FOLDER_PATH_RE)) {
    if (match[1]) push(match[1])
  }
  for (const match of withoutUrls.matchAll(FILE_EXT_PATH_RE)) {
    if (match[1]) push(match[1])
  }
  for (const key of nonPublicEntityKeys) {
    const trimmed = key.trim()
    if (trimmed.length < 2) continue
    const keyRe = new RegExp(
      `(?:^|[^A-Za-z0-9_.-])${escapeRegExp(trimmed)}(?=$|[^A-Za-z0-9_.-])`
    )
    if (keyRe.test(text)) push(trimmed)
  }
  return matches
}

function extractCheckableBullets(view: string, text: string): string[] {
  const lines = text.split(/\r?\n/)
  const hasHeadings = lines.some((line) => /^\s*#{1,3}\s+/.test(line))
  let currentHeading = ''
  const bullets: string[] = []

  for (const line of lines) {
    const headingMatch = line.match(/^\s*#{1,3}\s+(.+)$/)
    if (headingMatch) {
      currentHeading = headingMatch[1]!.trim().toLowerCase()
      continue
    }
    const bulletMatch = line.match(/^\s*(?:[-*•]|\d+[.)])\s+(.+)$/)
    if (!bulletMatch) continue
    const content = bulletMatch[1]!.trim()
    const normalized = content.toLowerCase().replace(/[.:]+$/, '')
    if (!normalized || normalized === 'none' || normalized === 'n/a') continue

    if (view === 'internal' && hasHeadings) {
      if (currentHeading !== 'changes') continue
    }
    if (
      view === 'public' &&
      (currentHeading === 'known issues' ||
        currentHeading === 'action required')
    ) {
      continue
    }
    bullets.push(content)
  }
  return bullets
}

export function findUnmatchedBullets(
  view: string,
  text: string,
  entries: ReadonlyArray<ValidatorChangeEntry>
): string[] {
  const bullets = extractCheckableBullets(view, text)
  if (bullets.length === 0) return []
  if (entries.length === 0) return bullets

  const entryTermSets = entries.map((entry) =>
    significantTerms(
      [
        entry.summary,
        entry.migration ?? '',
        entry.issueIdentifier ?? '',
        entry.issueTitle ?? '',
        entry.issueSummary ?? '',
      ].join(' ')
    )
  )

  const unmatched: string[] = []
  for (const bullet of bullets) {
    const bulletTerms = significantTerms(bullet)
    if (bulletTerms.size === 0) continue
    const matched = entryTermSets.some((entryTerms) => {
      for (const term of bulletTerms) {
        if (entryTerms.has(term)) return true
      }
      return false
    })
    if (!matched) unmatched.push(bullet)
  }
  return unmatched
}

function extractTextFromViewObject(record: Record<string, unknown>): string {
  const parts: string[] = []
  if (typeof record.headline === 'string' && record.headline.trim()) {
    parts.push(record.headline.trim())
  }
  if (typeof record.body === 'string' && record.body.trim()) {
    parts.push(record.body.trim())
  } else if (typeof record.text === 'string' && record.text.trim()) {
    parts.push(record.text.trim())
  } else if (typeof record.markdown === 'string' && record.markdown.trim()) {
    parts.push(record.markdown.trim())
  }
  return parts.join('\n')
}

function lintTextBlock(
  params: {
    view: string
    locale?: string
    text: string
    skipNoEntry?: boolean
  },
  context: {
    unitName: string
    version: string
    hasSucceededProdDeploy: boolean
    nonPublicEntityKeys: readonly string[]
    entries: ReadonlyArray<ValidatorChangeEntry>
  }
): ReleaseNotesWarning[] {
  const warnings: ReleaseNotesWarning[] = []
  if (!context.hasSucceededProdDeploy) {
    const shipped = claimsShippedWarning(params.text, {
      view: params.view,
      locale: params.locale,
      unitName: context.unitName,
      version: context.version,
    })
    if (shipped) warnings.push(shipped)
  }

  if (PUBLIC_VIEWS.has(params.view)) {
    const refs = findInternalReferences(
      params.text,
      context.nonPublicEntityKeys
    )
    for (const match of refs) {
      warnings.push({
        view: params.view,
        ...(params.locale ? { locale: params.locale } : {}),
        code: 'notes/internal-reference',
        message: `Public text contains an internal reference (${match}). Remove Issue keys, paths and internal names.`,
      })
    }
  }

  if (!params.skipNoEntry) {
    const unmatched = findUnmatchedBullets(
      params.view,
      params.text,
      context.entries
    )
    for (const _bullet of unmatched) {
      warnings.push({
        view: params.view,
        ...(params.locale ? { locale: params.locale } : {}),
        code: 'notes/no-entry',
        message:
          'This bullet does not match any change entry in this release. Remove it or record the change.',
      })
    }
  }

  return warnings
}

export function validateReleaseNotes(params: {
  unitName: string
  version: string
  hasSucceededProdDeploy: boolean
  nonPublicEntityKeys: readonly string[]
  entries: ReadonlyArray<ValidatorChangeEntry>
  notes: Record<string, unknown>
}): ReleaseNotesWarning[] {
  const warnings: ReleaseNotesWarning[] = []
  const ctx = {
    unitName: params.unitName,
    version: params.version,
    hasSucceededProdDeploy: params.hasSucceededProdDeploy,
    nonPublicEntityKeys: params.nonPublicEntityKeys,
    entries: params.entries,
  }

  for (const [view, raw] of Object.entries(params.notes)) {
    if (!RELEASE_VIEWS.has(view) || !raw || typeof raw !== 'object') continue
    const record = raw as Record<string, unknown>

    if (view === 'store') {
      const generic = record.generic === true
      const apple = record.apple
      const google = record.google
      if (
        (apple && typeof apple === 'object') ||
        (google && typeof google === 'object')
      ) {
        for (const storeText of [apple, google]) {
          if (!storeText || typeof storeText !== 'object') continue
          for (const [locale, value] of Object.entries(
            storeText as Record<string, unknown>
          )) {
            if (typeof value !== 'string') continue
            warnings.push(
              ...lintTextBlock(
                { view: 'store', locale, text: value, skipNoEntry: generic },
                ctx
              )
            )
          }
        }
        continue
      }
      // Localized store view fallback: { en: { body, state } }
      if (typeof record.state !== 'string') {
        for (const [locale, localized] of Object.entries(record)) {
          if (!localized || typeof localized !== 'object') continue
          const text = extractTextFromViewObject(
            localized as Record<string, unknown>
          )
          if (!text) continue
          warnings.push(
            ...lintTextBlock(
              { view: 'store', locale, text, skipNoEntry: generic },
              ctx
            )
          )
        }
        continue
      }
    }

    const directText = extractTextFromViewObject(record)
    if (directText) {
      warnings.push(...lintTextBlock({ view, text: directText }, ctx))
      continue
    }

    // Localized non-store view fallback: { en: { body, headline, state } }
    if (typeof record.state !== 'string') {
      for (const [locale, localized] of Object.entries(record)) {
        if (!localized || typeof localized !== 'object') continue
        const text = extractTextFromViewObject(
          localized as Record<string, unknown>
        )
        if (!text) continue
        warnings.push(...lintTextBlock({ view, locale, text }, ctx))
      }
    }
  }

  return warnings
}
