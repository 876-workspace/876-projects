import { parse as parseYaml } from 'yaml'
import type { KnowledgeSourceKind } from './types/knowledge.js'

export type KnowledgeParseError = {
  path: string
  line: number
  reason: string
}

export type ParsedAdrAlternative = {
  option: string
  reason: string
}

export type ParsedAdrDocument = {
  kind: 'adr'
  path: string
  stableId: string | null
  adrNumber: number
  slug: string
  title: string
  status: 'proposed' | 'accepted' | 'rejected' | 'superseded'
  supersededByAdrNumber: number | null
  category:
    | 'architecture'
    | 'domain'
    | 'product'
    | 'operations'
    | 'implementation'
    | null
  project: string | null
  bodyMarkdown: string
  alternatives: ParsedAdrAlternative[]
  consequencesMarkdown: string
}

export type ParsedGlossaryTermEntry = {
  term: string
  definition: string
  avoid: string[]
  status: 'proposed' | 'agreed' | 'retired'
  line: number
}

export type ParsedGlossaryDocument = {
  kind: 'glossary'
  path: string
  stableId: string | null
  context: string
  summary: string
  project: string | null
  terms: ParsedGlossaryTermEntry[]
}

export type ParsedGlossaryMapEntry = {
  context: string
  path: string
  project: string | null
  description: string | null
  line: number
}

export type ParsedGlossaryMapDocument = {
  kind: 'glossary-map'
  path: string
  stableId: string | null
  title: string
  entries: ParsedGlossaryMapEntry[]
}

export type ParsedKnowledgeDocument =
  | ParsedAdrDocument
  | ParsedGlossaryDocument
  | ParsedGlossaryMapDocument

export type KnowledgeParseResult<
  T extends ParsedKnowledgeDocument = ParsedKnowledgeDocument,
> =
  | { ok: true; document: T; errors: [] }
  | { ok: false; document: null; errors: KnowledgeParseError[] }

const IGNORED_PATH_SEGMENTS = new Set([
  '.git',
  'node_modules',
  'dist',
  'build',
  '.next',
  '.turbo',
  'coverage',
  'vendor',
  'worktrees',
  'plans',
])

const ADR_DIR_RE = /(?:^|\/)\.agents\/adr\/([^/]+\.md)$/i
const ADR_FILENAME_RE = /^(\d{4})-([a-z0-9][a-z0-9-]*)\.md$/

const VALID_ADR_STATUSES = new Set([
  'proposed',
  'accepted',
  'rejected',
  'superseded',
])
const VALID_ADR_CATEGORIES = new Set([
  'architecture',
  'domain',
  'product',
  'operations',
  'implementation',
])
const VALID_GLOSSARY_STATUSES = new Set(['proposed', 'agreed', 'retired'])

export function normalizeKnowledgePath(filePath: string): string {
  return filePath
    .replace(/\\/g, '/')
    .replace(/^\.?\//, '')
    .replace(/^\/+/, '')
}

export function isIgnoredKnowledgePath(filePath: string): boolean {
  const norm = normalizeKnowledgePath(filePath)
  const segments = norm.split('/')
  return segments.some((segment) => IGNORED_PATH_SEGMENTS.has(segment))
}

/**
 * Classifies a repository-relative file path as an ADR, glossary, or glossary
 * map. Returns null for unrelated files or paths inside ignored directories.
 */
export function classifyKnowledgeFile(
  filePath: string
): KnowledgeSourceKind | null {
  const norm = normalizeKnowledgePath(filePath)
  if (!norm || isIgnoredKnowledgePath(norm)) return null
  if (norm === 'GLOSSARY-MAP.md') return 'glossary-map'
  if (norm === 'GLOSSARY.md' || norm.endsWith('/GLOSSARY.md')) return 'glossary'
  const adrMatch = ADR_DIR_RE.exec(norm)
  if (adrMatch) {
    const fileName = adrMatch[1]!
    if (fileName.toLowerCase() === 'readme.md') return null
    return 'adr'
  }
  return null
}

type FrontMatterResult =
  | {
      ok: true
      data: Record<string, unknown>
      keyLines: Map<string, number>
      bodyStartLine: number
      bodyLines: string[]
    }
  | { ok: false; error: KnowledgeParseError }

function splitLines(content: string): string[] {
  return content.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n')
}

function parseFrontMatterWithLines(
  filePath: string,
  lines: string[]
): FrontMatterResult {
  if (lines.length === 0 || lines[0]?.trim() !== '---') {
    return {
      ok: true,
      data: {},
      keyLines: new Map(),
      bodyStartLine: 1,
      bodyLines: lines,
    }
  }
  let closingIndex = -1
  for (let i = 1; i < lines.length; i++) {
    if (lines[i]?.trim() === '---') {
      closingIndex = i
      break
    }
  }
  if (closingIndex === -1) {
    return {
      ok: false,
      error: {
        path: filePath,
        line: 1,
        reason: 'Unclosed YAML frontmatter (missing closing ---).',
      },
    }
  }
  const yamlLines = lines.slice(1, closingIndex)
  const keyLines = new Map<string, number>()
  yamlLines.forEach((line, idx) => {
    const match = /^([A-Za-z0-9_-]+)\s*:/.exec(line)
    if (match && !keyLines.has(match[1]!)) {
      keyLines.set(match[1]!, idx + 2)
    }
  })
  const yamlSource = yamlLines.join('\n')
  if (!yamlSource.trim()) {
    return {
      ok: true,
      data: {},
      keyLines,
      bodyStartLine: closingIndex + 2,
      bodyLines: lines.slice(closingIndex + 1),
    }
  }
  try {
    const parsed: unknown = parseYaml(yamlSource)
    if (parsed === null || parsed === undefined) {
      return {
        ok: true,
        data: {},
        keyLines,
        bodyStartLine: closingIndex + 2,
        bodyLines: lines.slice(closingIndex + 1),
      }
    }
    if (typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {
        ok: false,
        error: {
          path: filePath,
          line: 2,
          reason: 'YAML frontmatter must be a key-value mapping.',
        },
      }
    }
    return {
      ok: true,
      data: parsed as Record<string, unknown>,
      keyLines,
      bodyStartLine: closingIndex + 2,
      bodyLines: lines.slice(closingIndex + 1),
    }
  } catch (err: unknown) {
    const yamlErr = err as {
      linePos?: Array<{ line: number }>
      message?: string
    }
    const offsetLine = yamlErr.linePos?.[0]?.line ?? 1
    return {
      ok: false,
      error: {
        path: filePath,
        line: offsetLine + 1,
        reason: `Invalid YAML frontmatter: ${yamlErr.message?.split('\n')[0] ?? 'syntax error'}.`,
      },
    }
  }
}

function parseOptionalString(
  data: Record<string, unknown>,
  key: string,
  keyLines: Map<string, number>,
  filePath: string,
  errors: KnowledgeParseError[]
): string | null {
  const raw = data[key]
  if (raw === undefined || raw === null) return null
  if (typeof raw !== 'string' || !raw.trim()) {
    errors.push({
      path: filePath,
      line: keyLines.get(key) ?? 2,
      reason: `Frontmatter field "${key}" must be a non-empty string.`,
    })
    return null
  }
  return raw.trim()
}

function parseAdrStatus(
  raw: unknown,
  line: number,
  filePath: string,
  errors: KnowledgeParseError[]
): {
  status: ParsedAdrDocument['status']
  supersededByAdrNumber: number | null
} {
  if (raw === undefined || raw === null) {
    return { status: 'accepted', supersededByAdrNumber: null }
  }
  if (typeof raw !== 'string' || !raw.trim()) {
    errors.push({
      path: filePath,
      line,
      reason:
        'Frontmatter "status" must be proposed, accepted, rejected, or superseded.',
    })
    return { status: 'accepted', supersededByAdrNumber: null }
  }
  const normalized = raw.trim().toLowerCase()
  const supersededBy =
    /^superseded(?:\s+by)?\s+(?:adr[- ]?)?0*(\d+)$/i.exec(normalized)
  if (supersededBy) {
    return {
      status: 'superseded',
      supersededByAdrNumber: Number.parseInt(supersededBy[1]!, 10),
    }
  }
  if (normalized === 'deprecated') {
    return { status: 'superseded', supersededByAdrNumber: null }
  }
  if (VALID_ADR_STATUSES.has(normalized)) {
    return {
      status: normalized as ParsedAdrDocument['status'],
      supersededByAdrNumber: null,
    }
  }
  errors.push({
    path: filePath,
    line,
    reason: `Invalid status "${raw.trim()}". Use proposed, accepted, rejected, or superseded.`,
  })
  return { status: 'accepted', supersededByAdrNumber: null }
}

function parseConsideredOptions(
  lines: Array<{ line: number; text: string }>,
  filePath: string,
  errors: KnowledgeParseError[]
): ParsedAdrAlternative[] {
  const result: ParsedAdrAlternative[] = []
  for (const entry of lines) {
    const trimmed = entry.text.trim()
    if (!trimmed) continue
    const bulletMatch = /^(?:[-*]|\d+\.)\s+(.+)$/.exec(trimmed)
    if (!bulletMatch) {
      if (result.length > 0) {
        const last = result[result.length - 1]!
        last.reason = `${last.reason} ${trimmed}`.trim()
        continue
      }
      errors.push({
        path: filePath,
        line: entry.line,
        reason:
          'Considered options must be bullet items like "- Option: why it was not chosen.".',
      })
      continue
    }
    const item = bulletMatch[1]!.trim()
    const boldColon = /^\*\*([^*]+?)\*\*\s*(?::|—|–|-)\s*(.+)$/.exec(item)
    const boldInnerColon = /^\*\*([^*]+?):\*\*\s*(.+)$/.exec(item)
    const plainColon = /^([^:—–]+?)\s*(?::|—|–)\s+(.+)$/.exec(item)
    const matched = boldColon ?? boldInnerColon ?? plainColon
    if (!matched || !matched[1]?.trim() || !matched[2]?.trim()) {
      errors.push({
        path: filePath,
        line: entry.line,
        reason:
          'Each considered option must include both the option name and reason (e.g. "- **Option**: reason").',
      })
      continue
    }
    result.push({
      option: matched[1].trim(),
      reason: matched[2].trim(),
    })
  }
  return result
}

/** Parses `.agents/adr/NNNN-slug.md` into structured decision content. */
export function parseAdrFile(
  filePath: string,
  content: string
): KnowledgeParseResult<ParsedAdrDocument> {
  const normPath = normalizeKnowledgePath(filePath)
  const errors: KnowledgeParseError[] = []

  const fileName = normPath.split('/').pop() ?? normPath
  const nameMatch = ADR_FILENAME_RE.exec(fileName)
  if (!nameMatch) {
    return {
      ok: false,
      document: null,
      errors: [
        {
          path: normPath,
          line: 1,
          reason:
            'ADR file name must match NNNN-slug.md (four digits and lowercase kebab-case slug).',
        },
      ],
    }
  }
  const adrNumber = Number.parseInt(nameMatch[1]!, 10)
  const slug = nameMatch[2]!

  const lines = splitLines(content)
  const fm = parseFrontMatterWithLines(normPath, lines)
  if (!fm.ok) {
    return { ok: false, document: null, errors: [fm.error] }
  }

  const stableId = parseOptionalString(
    fm.data,
    'id',
    fm.keyLines,
    normPath,
    errors
  )
  const project = parseOptionalString(
    fm.data,
    'project',
    fm.keyLines,
    normPath,
    errors
  )
  const { status, supersededByAdrNumber } = parseAdrStatus(
    fm.data.status,
    fm.keyLines.get('status') ?? 2,
    normPath,
    errors
  )
  let category: ParsedAdrDocument['category'] = null
  if (fm.data.category !== undefined && fm.data.category !== null) {
    const rawCat =
      typeof fm.data.category === 'string'
        ? fm.data.category.trim().toLowerCase()
        : ''
    if (!VALID_ADR_CATEGORIES.has(rawCat)) {
      errors.push({
        path: normPath,
        line: fm.keyLines.get('category') ?? 2,
        reason: `Invalid category "${String(fm.data.category)}". Use architecture, domain, product, operations, or implementation.`,
      })
    } else {
      category = rawCat as ParsedAdrDocument['category']
    }
  }

  let title = ''
  let titleIndex = -1
  for (let i = 0; i < fm.bodyLines.length; i++) {
    const trimmed = fm.bodyLines[i]!.trim()
    if (!trimmed) continue
    const h1 = /^#\s+(.+)$/.exec(trimmed)
    if (!h1) {
      errors.push({
        path: normPath,
        line: fm.bodyStartLine + i,
        reason: 'ADR must start with a "# Title" heading.',
      })
      return { ok: false, document: null, errors }
    }
    title = h1[1]!
      .trim()
      .replace(/^(?:ADR[- ]?\d{1,4}|D\d{1,4}|\d{4})(?:\s*[:—–-]\s*|\s+)/i, '')
      .trim()
    if (!title) {
      errors.push({
        path: normPath,
        line: fm.bodyStartLine + i,
        reason: 'ADR title heading cannot be empty.',
      })
      return { ok: false, document: null, errors }
    }
    titleIndex = i
    break
  }

  if (titleIndex === -1) {
    errors.push({
      path: normPath,
      line: fm.bodyStartLine,
      reason: 'ADR must start with a "# Title" heading.',
    })
    return { ok: false, document: null, errors }
  }

  const preambleLines: string[] = []
  let activeSection: 'options' | 'consequences' | 'other' | null = null
  const optionLines: Array<{ line: number; text: string }> = []
  const consequenceLines: string[] = []
  const extraLines: string[] = []

  for (let i = titleIndex + 1; i < fm.bodyLines.length; i++) {
    const lineText = fm.bodyLines[i]!
    const lineNum = fm.bodyStartLine + i
    const h2 = /^##\s+(.+)$/.exec(lineText.trim())
    if (h2) {
      const heading = h2[1]!.trim()
      if (/^(?:considered\s+options|alternatives(?:\s+considered)?)$/i.test(heading)) {
        activeSection = 'options'
      } else if (/^consequences$/i.test(heading)) {
        activeSection = 'consequences'
      } else {
        activeSection = 'other'
        extraLines.push(lineText)
      }
      continue
    }
    if (activeSection === null) {
      preambleLines.push(lineText)
    } else if (activeSection === 'options') {
      optionLines.push({ line: lineNum, text: lineText })
    } else if (activeSection === 'consequences') {
      consequenceLines.push(lineText)
    } else {
      extraLines.push(lineText)
    }
  }

  const bodyMarkdown = preambleLines.join('\n').trim()
  if (!bodyMarkdown) {
    errors.push({
      path: normPath,
      line: fm.bodyStartLine + titleIndex + 1,
      reason:
        'Missing decision paragraph after the title (one to three sentences stating context, choice, and reason).',
    })
  }

  if (bodyMarkdown) {
    const bodyStartIndex = preambleLines.findIndex((line) => line.trim() !== '')
    let secondParagraph = -1
    let sawBlank = false
    for (let i = bodyStartIndex; i < preambleLines.length; i++) {
      const blank = preambleLines[i]!.trim() === ''
      if (blank) sawBlank = true
      else if (sawBlank) {
        secondParagraph = i
        break
      }
    }
    const firstLine = fm.bodyStartLine + titleIndex + 1
    if (secondParagraph !== -1) {
      errors.push({
        path: normPath,
        line: firstLine + secondParagraph,
        reason:
          'A decision is a title and one short paragraph; move anything else under "## Considered options" or "## Consequences".',
      })
    } else if (countSentences(bodyMarkdown) > MAX_DECISION_SENTENCES) {
      errors.push({
        path: normPath,
        line: firstLine + bodyStartIndex,
        reason: `A decision paragraph is one to ${MAX_DECISION_SENTENCES} sentences; shorten it to the context, the choice and the reason.`,
      })
    }
  }

  const alternatives = parseConsideredOptions(optionLines, normPath, errors)
  const consequencesParts = [
    consequenceLines.join('\n').trim(),
    extraLines.join('\n').trim(),
  ].filter(Boolean)
  const consequencesMarkdown = consequencesParts.join('\n\n')

  if (errors.length > 0) {
    return { ok: false, document: null, errors }
  }

  return {
    ok: true,
    document: {
      kind: 'adr',
      path: normPath,
      stableId,
      adrNumber,
      slug,
      title,
      status,
      supersededByAdrNumber,
      category,
      project,
      bodyMarkdown,
      alternatives,
      consequencesMarkdown,
    },
    errors: [],
  }
}

const MAX_DECISION_SENTENCES = 3

function countSentences(text: string): number {
  return (
    text.replace(/\s+/g, ' ').match(/[.!?](?=\s+[A-Z`"'(\[*_]|\s*$)/g) ?? []
  ).length
}

const AVOID_LINE_RE = /^(?:[-*]\s+)?(?:_Avoid_\s*:|\*Avoid\*\s*:|_Avoid:_|Avoid:)\s*(.+)$/i
const INLINE_AVOID_RE = /\s+(?:_Avoid_\s*:|\*Avoid\*\s*:|_Avoid:_)\s*(.+)$/i
const STATUS_LINE_RE = /^(?:[-*]\s+)?(?:_Status_\s*:|\*Status\*\s*:|_Status:_)\s*(.+)$/i
const TERM_LINE_RE = /^(?:[-*]\s+)?\*\*([^*]+?)\*\*\s*:\s*(.*)$/
const TERM_INNER_COLON_RE = /^(?:[-*]\s+)?\*\*([^*]+?):\*\*\s*(.*)$/

function parseAvoidWords(raw: string): string[] {
  const cleaned = raw.trim().replace(/\.$/, '')
  if (!cleaned || /^(?:none|n\/a|—|-)$/i.test(cleaned)) return []
  const seen = new Set<string>()
  const words: string[] = []
  for (const part of cleaned.split(/[,;]/)) {
    const word = part
      .trim()
      .replace(/^["'`_]+|["'`_.]+$/g, '')
      .trim()
    if (!word) continue
    const key = word.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    words.push(word)
  }
  return words
}

/** Parses `GLOSSARY.md` into a context summary and canonical domain terms. */
export function parseGlossaryFile(
  filePath: string,
  content: string
): KnowledgeParseResult<ParsedGlossaryDocument> {
  const normPath = normalizeKnowledgePath(filePath)
  const errors: KnowledgeParseError[] = []

  const lines = splitLines(content)
  const fm = parseFrontMatterWithLines(normPath, lines)
  if (!fm.ok) {
    return { ok: false, document: null, errors: [fm.error] }
  }

  const stableId = parseOptionalString(
    fm.data,
    'id',
    fm.keyLines,
    normPath,
    errors
  )
  const fmProject = parseOptionalString(
    fm.data,
    'project',
    fm.keyLines,
    normPath,
    errors
  )
  const fmContext = parseOptionalString(
    fm.data,
    'context',
    fm.keyLines,
    normPath,
    errors
  )

  let contextHeading = ''
  let titleIndex = -1
  for (let i = 0; i < fm.bodyLines.length; i++) {
    const trimmed = fm.bodyLines[i]!.trim()
    if (!trimmed) continue
    const h1 = /^#\s+(.+)$/.exec(trimmed)
    if (!h1) {
      errors.push({
        path: normPath,
        line: fm.bodyStartLine + i,
        reason: 'GLOSSARY.md must start with a "# Context" heading.',
      })
      return { ok: false, document: null, errors }
    }
    contextHeading = h1[1]!.trim()
    titleIndex = i
    break
  }

  if (titleIndex === -1 || !contextHeading) {
    errors.push({
      path: normPath,
      line: fm.bodyStartLine,
      reason: 'GLOSSARY.md must start with a "# Context" heading.',
    })
    return { ok: false, document: null, errors }
  }

  let languageIndex = -1
  const summaryLines: string[] = []
  for (let i = titleIndex + 1; i < fm.bodyLines.length; i++) {
    const trimmed = fm.bodyLines[i]!.trim()
    const h2 = /^##\s+(.+)$/.exec(trimmed)
    if (h2 && /^language$/i.test(h2[1]!.trim())) {
      languageIndex = i
      break
    }
    if (h2) {
      errors.push({
        path: normPath,
        line: fm.bodyStartLine + i,
        reason: `Expected "## Language" section before "## ${h2[1]!.trim()}".`,
      })
      break
    }
    summaryLines.push(fm.bodyLines[i]!)
  }

  if (languageIndex === -1) {
    errors.push({
      path: normPath,
      line: fm.bodyStartLine + Math.max(titleIndex, fm.bodyLines.length - 1),
      reason: 'GLOSSARY.md must contain a "## Language" section.',
    })
    return { ok: false, document: null, errors }
  }

  const summary = summaryLines.join('\n').trim()
  if (!summary) {
    errors.push({
      path: normPath,
      line: fm.bodyStartLine + languageIndex,
      reason:
        'GLOSSARY.md must include one or two sentences describing the context before "## Language".',
    })
  }

  const terms: ParsedGlossaryTermEntry[] = []
  const seenTerms = new Set<string>()
  let current: ParsedGlossaryTermEntry | null = null
  let inCodeFence = false

  for (let i = languageIndex + 1; i < fm.bodyLines.length; i++) {
    const rawLine = fm.bodyLines[i]!
    const trimmed = rawLine.trim()
    const lineNum = fm.bodyStartLine + i

    if (/^(`{3,}|~{3,})/.test(trimmed)) {
      inCodeFence = !inCodeFence
      if (inCodeFence) {
        errors.push({
          path: normPath,
          line: lineNum,
          reason:
            'GLOSSARY.md describes domain language only and must not include code blocks.',
        })
      }
      continue
    }
    if (inCodeFence) continue
    if (!trimmed || /^<!--[\s\S]*-->$/.test(trimmed)) continue

    // Another H2 stops the Language section only if it's a clearly separate note section?
    // Keep strict: no unexpected H2 sections inside Language, or ignore empty notes.
    if (/^##\s+/.test(trimmed)) {
      errors.push({
        path: normPath,
        line: lineNum,
        reason: `Unexpected section "${trimmed}" under "## Language". Keep only domain terms here.`,
      })
      continue
    }

    const avoidMatch = AVOID_LINE_RE.exec(trimmed)
    if (avoidMatch) {
      if (!current) {
        errors.push({
          path: normPath,
          line: lineNum,
          reason: '"_Avoid_:" must follow a "**Term**:" entry.',
        })
        continue
      }
      const words = parseAvoidWords(avoidMatch[1]!)
      const existingLower = new Set(current.avoid.map((w) => w.toLowerCase()))
      for (const word of words) {
        if (!existingLower.has(word.toLowerCase())) {
          current.avoid.push(word)
          existingLower.add(word.toLowerCase())
        }
      }
      continue
    }

    const statusMatch = STATUS_LINE_RE.exec(trimmed)
    if (statusMatch) {
      if (!current) {
        errors.push({
          path: normPath,
          line: lineNum,
          reason: '"_Status_:" must follow a "**Term**:" entry.',
        })
        continue
      }
      const val = statusMatch[1]!.trim().toLowerCase().replace(/\.$/, '')
      if (!VALID_GLOSSARY_STATUSES.has(val)) {
        errors.push({
          path: normPath,
          line: lineNum,
          reason: `Invalid term status "${statusMatch[1]!.trim()}". Use proposed, agreed, or retired.`,
        })
      } else {
        current.status = val as ParsedGlossaryTermEntry['status']
      }
      continue
    }

    const termMatch = TERM_LINE_RE.exec(trimmed) ?? TERM_INNER_COLON_RE.exec(trimmed)
    if (termMatch) {
      const termName = termMatch[1]!.trim()
      let defText = termMatch[2]!.trim()
      let avoid: string[] = []
      const inlineAvoid = INLINE_AVOID_RE.exec(defText)
      if (inlineAvoid) {
        avoid = parseAvoidWords(inlineAvoid[1]!)
        defText = defText.slice(0, inlineAvoid.index).trim()
      }
      if (!termName) {
        errors.push({
          path: normPath,
          line: lineNum,
          reason: 'Glossary term name cannot be empty.',
        })
        current = null
        continue
      }
      if (!defText) {
        errors.push({
          path: normPath,
          line: lineNum,
          reason: `Term "${termName}" is missing a definition.`,
        })
        current = null
        continue
      }
      const key = termName.toLowerCase()
      if (seenTerms.has(key)) {
        errors.push({
          path: normPath,
          line: lineNum,
          reason: `Duplicate glossary term "${termName}".`,
        })
        current = null
        continue
      }
      seenTerms.add(key)
      const isUncertain =
        /\b(?:uncertain|needs owner review|for owner review|confirm with owner|owner to confirm)\b/i.test(
          defText
        )
      current = {
        term: termName,
        definition: defText,
        avoid,
        status: isUncertain ? 'proposed' : 'agreed',
        line: lineNum,
      }
      terms.push(current)
      continue
    }

    if (current) {
      let extra = trimmed
      const inlineAvoid = INLINE_AVOID_RE.exec(extra)
      if (inlineAvoid) {
        const words = parseAvoidWords(inlineAvoid[1]!)
        const existingLower = new Set(current.avoid.map((w) => w.toLowerCase()))
        for (const word of words) {
          if (!existingLower.has(word.toLowerCase())) {
            current.avoid.push(word)
            existingLower.add(word.toLowerCase())
          }
        }
        extra = extra.slice(0, inlineAvoid.index).trim()
      }
      if (extra) {
        current.definition = `${current.definition} ${extra}`.trim()
        if (
          /\b(?:uncertain|needs owner review|for owner review|confirm with owner|owner to confirm)\b/i.test(
            extra
          )
        ) {
          current.status = 'proposed'
        }
      }
      continue
    }

    errors.push({
      path: normPath,
      line: lineNum,
      reason:
        'Expected a glossary term formatted as "**Term**: one or two sentences.".',
    })
  }

  if (terms.length === 0 && errors.length === 0) {
    errors.push({
      path: normPath,
      line: fm.bodyStartLine + languageIndex,
      reason: '"## Language" must define at least one term.',
    })
  }

  if (errors.length > 0) {
    return { ok: false, document: null, errors }
  }

  return {
    ok: true,
    document: {
      kind: 'glossary',
      path: normPath,
      stableId,
      context: fmContext ?? contextHeading,
      summary,
      project: fmProject,
      terms,
    },
    errors: [],
  }
}

function extractGlossaryPathToken(cell: string): string | null {
  const linkMatch = /\[[^\]]*\]\(([^)]+)\)/.exec(cell)
  if (linkMatch) return normalizeKnowledgePath(linkMatch[1]!.trim())
  const codeMatch = /`([^`]+)`/.exec(cell)
  if (codeMatch) return normalizeKnowledgePath(codeMatch[1]!.trim())
  const bareMatch = /([A-Za-z0-9_./-]*GLOSSARY\.md)\b/.exec(cell)
  if (bareMatch) return normalizeKnowledgePath(bareMatch[1]!.trim())
  return null
}

/** Parses root `GLOSSARY-MAP.md` linking repository contexts to `GLOSSARY.md` files. */
export function parseGlossaryMapFile(
  filePath: string,
  content: string
): KnowledgeParseResult<ParsedGlossaryMapDocument> {
  const normPath = normalizeKnowledgePath(filePath)
  const errors: KnowledgeParseError[] = []

  const lines = splitLines(content)
  const fm = parseFrontMatterWithLines(normPath, lines)
  if (!fm.ok) {
    return { ok: false, document: null, errors: [fm.error] }
  }

  const stableId = parseOptionalString(
    fm.data,
    'id',
    fm.keyLines,
    normPath,
    errors
  )

  let title = ''
  let titleIndex = -1
  for (let i = 0; i < fm.bodyLines.length; i++) {
    const trimmed = fm.bodyLines[i]!.trim()
    if (!trimmed) continue
    const h1 = /^#\s+(.+)$/.exec(trimmed)
    if (!h1) {
      errors.push({
        path: normPath,
        line: fm.bodyStartLine + i,
        reason: 'GLOSSARY-MAP.md must start with a "# Title" heading.',
      })
      return { ok: false, document: null, errors }
    }
    title = h1[1]!.trim()
    titleIndex = i
    break
  }

  if (titleIndex === -1 || !title) {
    errors.push({
      path: normPath,
      line: fm.bodyStartLine,
      reason: 'GLOSSARY-MAP.md must start with a "# Title" heading.',
    })
    return { ok: false, document: null, errors }
  }

  const entries: ParsedGlossaryMapEntry[] = []
  const seenPaths = new Set<string>()
  let tableHeaderCols: string[] | null = null

  for (let i = titleIndex + 1; i < fm.bodyLines.length; i++) {
    const trimmed = fm.bodyLines[i]!.trim()
    const lineNum = fm.bodyStartLine + i
    if (!trimmed) {
      tableHeaderCols = null
      continue
    }

    if (trimmed.startsWith('|')) {
      const cells = trimmed
        .replace(/^\||\|$/g, '')
        .split('|')
        .map((c) => c.trim())
      if (cells.every((c) => /^:?-{2,}:?$/.test(c))) continue
      if (!tableHeaderCols) {
        tableHeaderCols = cells.map((c) => c.toLowerCase())
        continue
      }
      const pathCellIdx = tableHeaderCols.findIndex((h) =>
        /path|file|glossary/i.test(h)
      )
      const contextCellIdx = tableHeaderCols.findIndex((h) =>
        /context|domain|name/i.test(h)
      )
      const projectCellIdx = tableHeaderCols.findIndex((h) =>
        /project|scope/i.test(h)
      )
      const descCellIdx = tableHeaderCols.findIndex((h) =>
        /summary|description|covers|owns/i.test(h)
      )
      const rawPathCell =
        pathCellIdx >= 0
          ? (cells[pathCellIdx] ?? '')
          : (cells.find((c) => c.includes('GLOSSARY.md')) ?? '')
      const targetPath = extractGlossaryPathToken(rawPathCell)
      if (!targetPath) {
        errors.push({
          path: normPath,
          line: lineNum,
          reason: 'Glossary map row must reference a GLOSSARY.md path.',
        })
        continue
      }
      if (targetPath.includes('..') || !targetPath.endsWith('GLOSSARY.md')) {
        errors.push({
          path: normPath,
          line: lineNum,
          reason: `Invalid glossary path "${targetPath}". Use a repository-relative path ending in GLOSSARY.md.`,
        })
        continue
      }
      const contextName = (
        (contextCellIdx >= 0 ? cells[contextCellIdx] : cells[0]) ?? ''
      )
        .replace(/^\*\*|\*\*$/g, '')
        .trim()
      if (!contextName) {
        errors.push({
          path: normPath,
          line: lineNum,
          reason: 'Glossary map row is missing a context name.',
        })
        continue
      }
      const rawProject =
        projectCellIdx >= 0 ? (cells[projectCellIdx] ?? '').trim() : ''
      const project =
        rawProject && !/^(?:—|-|none)$/i.test(rawProject)
          ? rawProject.replace(/^`|`$/g, '')
          : null
      const description =
        descCellIdx >= 0 ? (cells[descCellIdx] ?? '').trim() || null : null
      if (!seenPaths.has(targetPath)) {
        seenPaths.add(targetPath)
        entries.push({
          context: contextName,
          path: targetPath,
          project,
          description,
          line: lineNum,
        })
      }
      continue
    }

    tableHeaderCols = null
    const bulletMatch = /^(?:[-*])\s+(.+)$/.exec(trimmed)
    if (bulletMatch) {
      const text = bulletMatch[1]!.trim()
      const targetPath = extractGlossaryPathToken(text)
      if (!targetPath) continue
      if (targetPath.includes('..') || !targetPath.endsWith('GLOSSARY.md')) {
        errors.push({
          path: normPath,
          line: lineNum,
          reason: `Invalid glossary path "${targetPath}". Use a repository-relative path ending in GLOSSARY.md.`,
        })
        continue
      }
      const boldName = /^\*\*([^*]+?)\*\*/.exec(text)?.[1]?.trim()
      const linkName = /\[([^\]]+)\]\([^)]+\)/.exec(text)?.[1]?.trim()
      const contextName = boldName || linkName || targetPath
      const projectMatch = /\bproject\s*:\s*([A-Za-z0-9_-]+)/i.exec(text)
      const descMatch = /(?::|—|–)\s+(.+)$/.exec(
        text.replace(/\[[^\]]*\]\([^)]+\)/g, '').replace(/`[^`]+`/g, '')
      )
      if (!seenPaths.has(targetPath)) {
        seenPaths.add(targetPath)
        entries.push({
          context: contextName,
          path: targetPath,
          project: projectMatch ? projectMatch[1]! : null,
          description: descMatch ? descMatch[1]!.trim() : null,
          line: lineNum,
        })
      }
    }
  }

  if (entries.length === 0 && errors.length === 0) {
    errors.push({
      path: normPath,
      line: fm.bodyStartLine + titleIndex,
      reason:
        'GLOSSARY-MAP.md must list at least one context referencing a GLOSSARY.md file.',
    })
  }

  if (errors.length > 0) {
    return { ok: false, document: null, errors }
  }

  return {
    ok: true,
    document: {
      kind: 'glossary-map',
      path: normPath,
      stableId,
      title,
      entries,
    },
    errors: [],
  }
}

/** Parses an ADR, GLOSSARY.md, or GLOSSARY-MAP.md file based on its kind or path. */
export function parseKnowledgeFile(
  filePath: string,
  content: string,
  kind?: KnowledgeSourceKind
): KnowledgeParseResult {
  const normPath = normalizeKnowledgePath(filePath)
  const resolvedKind = kind ?? classifyKnowledgeFile(normPath)
  if (!resolvedKind) {
    return {
      ok: false,
      document: null,
      errors: [
        {
          path: normPath,
          line: 1,
          reason:
            'Unsupported knowledge file path. Expected .agents/adr/NNNN-slug.md, GLOSSARY.md, or GLOSSARY-MAP.md.',
        },
      ],
    }
  }
  if (resolvedKind === 'adr') return parseAdrFile(normPath, content)
  if (resolvedKind === 'glossary') return parseGlossaryFile(normPath, content)
  return parseGlossaryMapFile(normPath, content)
}
