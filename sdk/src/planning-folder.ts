import { parse as parseYaml } from 'yaml'
import { PHASE_NOTE_KINDS, type PhaseNoteKind } from './plan-phases.js'
import type { PlanDocumentKind } from './plans.js'
import { ISSUE_KEY_PATTERN } from './agent-work-name.js'
import { checkRecordWriting } from './work-lints.js'
import {
  mapReviewVerdict,
  parseOrchestratorReviews,
  type ParsedCorrection,
  type ParsedFinding,
  type ParsedReview,
} from './planning-folder-review.js'

export {
  mapReviewVerdict,
  parseOrchestratorReviews,
  type ParsedCorrection,
  type ParsedFinding,
  type ParsedReview,
}

export type FolderFile = { path: string; content: string }
export type ParsedDocument = FolderFile & {
  kind: PlanDocumentKind
  title: string
}

export function planDocumentKindForPath(path: string): PlanDocumentKind {
  if (path === 'runbook.md') return 'runbook'
  if (path.startsWith('guidance/')) return 'guidance'
  if (path.startsWith('research/')) return 'research'
  if (path.startsWith('verification/')) return 'verification'
  if (path.startsWith('references/')) return 'reference'
  return 'other'
}

export type ParsedBrief = {
  path: string
  key: string
  number: number
  letter: string | null
  slug: string
  title: string
  objective: string | null
  size: 'small' | 'medium' | 'large' | null
  parentKey: string | null
  parentSections: string[]
  scopePaths: string[]
  forbiddenPaths: string[]
  dependsOn: string[]
  isSharedRules: boolean
  body: string
}

export type ParsedDecision = {
  path: string
  number: number
  sourceNumber?: number
  recordId?: string
  title: string
  status: 'proposed' | 'accepted' | 'rejected' | 'superseded'
  /** Set when the status words or an `OPEN:` title make it an open question. */
  kind?: 'open-question'
  /**
   * The phases the front matter names; empty means the whole Plan. Null without
   * a `phases` key: then the Briefs that name the Decision decide.
   */
  phases: number[] | null
  supersedes: number | null
  body: string
  sections: {
    context: string
    decision: string
    rationale: string
    alternatives: string
    consequences: string
    verification: string
  }
}

export type ParsedReport = {
  path: string
  briefKey: string
  status: 'complete' | 'partial' | 'blocked' | 'unknown'
  result: string | null
  worker: {
    harness: string
    account: string | null
    model: string
    effort: string | null
  } | null
  attempt: number
  started: string | null
  ended: string | null
  body: string
  reviews: ParsedReview[]
}

export type ParsedGoal = {
  key: string | null
  name: string | null
}

export type ParsedBriefNote = {
  path: string
  briefKey: string
  kind: PhaseNoteKind
  briefRevision: number | null
  date: string | null
  title: string | null
  /** The note's own reference when exported (`ref:<id>`); import is idempotent on it. */
  ref: string | null
  /** True when the exported heading says the blocker was resolved. */
  resolved: boolean
  body: string
}

export type ParsedFolder = {
  plan: {
    title: string
    body: string
    phaseNames?: Record<number, string>
    /** Issue keys in the Issue column of the phase table, by phase number. */
    phaseIssueKeys?: Record<number, string[]>
  } | null
  goal: ParsedGoal | null
  issueKey: string | null
  briefs: ParsedBrief[]
  notes: ParsedBriefNote[]
  decisions: ParsedDecision[]
  /** Decision files left out of `decisions`: their number is already taken. */
  duplicateDecisions: { path: string; firstPath: string }[]
  reports: ParsedReport[]
  documents: ParsedDocument[]
  skippedTools: number
  manifest: unknown | null
  problems: { path: string; message: string }[]
}

function parseFrontMatter(content: string): {
  frontMatter: Record<string, unknown>
  body: string
  /** There is a front matter block, but it is not a YAML mapping. */
  unreadable?: boolean
} {
  const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/)
  if (!match) {
    return { frontMatter: {}, body: content }
  }
  try {
    const parsed = parseYaml(match[1])
    return {
      frontMatter:
        parsed && typeof parsed === 'object'
          ? (parsed as Record<string, unknown>)
          : {},
      body: content.slice(match[0].length),
      unreadable:
        parsed != null && (typeof parsed !== 'object' || Array.isArray(parsed)),
    }
  } catch {
    return {
      frontMatter: {},
      body: content.slice(match[0].length),
      unreadable: true,
    }
  }
}

function parseBriefSize(val: unknown): 'small' | 'medium' | 'large' | null {
  if (typeof val !== 'string') return null
  const s = val.trim().toLowerCase()
  if (s === 'small' || s === 's') return 'small'
  if (s === 'medium' || s === 'm') return 'medium'
  if (s === 'large' || s === 'l') return 'large'
  return null
}

function toStringArray(val: unknown): string[] {
  if (!Array.isArray(val)) return []
  return val.map((item) => String(item))
}

function toIsoOrString(val: unknown): string | null {
  if (val == null) return null
  if (val instanceof Date) return val.toISOString()
  return String(val)
}

const DECISION_STATUS_WORDS: Record<string, ParsedDecision['status'] | 'open'> =
  {
    proposed: 'proposed',
    agreed: 'proposed',
    open: 'open',
    accepted: 'accepted',
    rejected: 'rejected',
    superseded: 'superseded',
  }

const STATUS_LINE_RE =
  /^(?:[-*]\s+)?(?:\*\*)?Status(?:\*\*)?[ \t]*:(?:\*\*)?[ \t]*(\S.*)$/im

/** The text that states a Decision's status: front matter, `Status:`, `## Status`. */
function decisionStatusText(
  frontMatter: Record<string, unknown>,
  body: string
): string | null {
  const value = frontMatter.status
  if (value != null && String(value).trim()) return String(value).trim()
  const prose = stripFencedCodeBlocks(body)
  const line = prose.match(STATUS_LINE_RE)
  if (line) return line[1]!.trim()
  const lines = prose.split(/\r?\n/)
  const heading = lines.findIndex((entry) => /^##\s+Status\s*$/i.test(entry))
  if (heading === -1) return null
  const paragraph: string[] = []
  for (const entry of lines.slice(heading + 1)) {
    const text = entry.trim()
    if (/^#{1,6}\s/.test(text) || (!text && paragraph.length)) break
    if (text) paragraph.push(text)
  }
  return paragraph.join(' ') || null
}

/** The first word decides; a later "open" makes it an open question. */
function readDecisionStatus(text: string | null): {
  status: ParsedDecision['status']
  open: boolean
  unknownWord?: string
} {
  if (text === null) return { status: 'proposed', open: false }
  const plain = text.replace(/^[\s*_`["']+/, '')
  const word = plain.match(/^[a-z]+/i)?.[0] ?? ''
  const meaning = Object.hasOwn(DECISION_STATUS_WORDS, word.toLowerCase())
    ? DECISION_STATUS_WORDS[word.toLowerCase()]!
    : null
  if (meaning === null)
    return {
      status: 'proposed',
      open: false,
      unknownWord: word || text.split(/\s+/)[0]!,
    }
  if (meaning === 'open' || /\bopen\b/i.test(plain.slice(word.length)))
    return { status: 'proposed', open: true }
  return { status: meaning, open: false }
}

/** `phases: 2`, `phases: [2, 5]` or `phases: all`. */
function readDecisionPhases(value: unknown): {
  phases: number[] | null
  unknown: string[]
} {
  if (value == null) return { phases: null, unknown: [] }
  const numbers = new Set<number>()
  const unknown: string[] = []
  let all = false
  for (const entry of Array.isArray(value) ? value : [value]) {
    const text = String(entry).trim()
    if (text.toLowerCase() === 'all') all = true
    else if (/^\d+$/.test(text) && Number(text) > 0) numbers.add(Number(text))
    else unknown.push(text)
  }
  return { phases: all ? [] : [...numbers].sort((a, b) => a - b), unknown }
}

/** Whether a Brief names this Decision by its file or number, in this folder. */
function briefNamesDecision(
  body: string,
  decision: Pick<ParsedDecision, 'number' | 'path'>,
  folder: string
): boolean {
  const text = stripFencedCodeBlocks(body)
  const fileName = decision.path.split('/').pop()!
  const ownFolder = folder.split('/').filter(Boolean).pop()
  for (const match of text.matchAll(/(?<![A-Za-z0-9_-])D(\d{2,10})(?!\w)/g)) {
    if (Number(match[1]) !== decision.number) continue
    const before = text.slice(0, match.index).match(/[\w./#-]*$/)![0]
    if (/[/#]/.test(before)) {
      // A longer path holds another plan, unless it leads into this folder.
      const segments = before
        .split('/')
        .filter((part) => !/^\.{0,2}$/.test(part))
      if (segments.pop() !== 'decisions') continue
      if (segments.length && segments.pop() !== ownFolder) continue
    }
    const after = text.slice(match.index + match[0].length)
    const file = after.match(/^-[a-z0-9-]+\.md/)?.[0]
    if (file) {
      if (`${match[0]}${file}` === fileName) return true
      continue
    }
    // "D04 of `another-plan`".
    const otherPlan = after.match(/^`?\s+of\s+`([a-z0-9]+(?:-[a-z0-9]+)+)`/)
    if (otherPlan && otherPlan[1] !== ownFolder) continue
    return true
  }
  return false
}

/**
 * The phases a Decision applies to; empty means the whole Plan. Its own `phases`
 * key wins; otherwise each phase whose Brief names it is one.
 */
export function decisionPhaseNumbers(
  decision: Pick<ParsedDecision, 'number' | 'path' | 'phases'>,
  briefs: readonly { number: number; body: string }[],
  folder: string
): number[] {
  if (decision.phases !== null) return decision.phases
  const named = briefs
    .filter(
      (brief) =>
        brief.number > 0 && briefNamesDecision(brief.body, decision, folder)
    )
    .map((brief) => brief.number)
  return [...new Set(named)].sort((a, b) => a - b)
}

/** The path of the one problem that counts the files an import cannot accept. */
const ACCEPTED_DECISIONS_PATH = 'decisions/'

export function acceptedDecisionsProblem(count: number) {
  return {
    path: ACCEPTED_DECISIONS_PATH,
    message: `${count} Decision ${count === 1 ? 'file says' : 'files say'} accepted. An import cannot accept a Decision for an agent, so ${count === 1 ? 'it stays' : 'they stay'} proposed; the approval of the plan accepts ${count === 1 ? 'it' : 'them'}.`,
  }
}

/** Adds up the counts of an import that was sent in several requests. */
export function mergeAcceptedDecisionProblems<
  T extends { path: string; message: string },
>(problems: readonly T[]): { path: string; message: string }[] {
  const counted = problems.filter((p) => p.path === ACCEPTED_DECISIONS_PATH)
  if (counted.length < 2) return [...problems]
  const total = counted.reduce(
    (sum, p) => sum + Number.parseInt(p.message, 10),
    0
  )
  return [
    ...problems.filter((p) => p.path !== ACCEPTED_DECISIONS_PATH),
    acceptedDecisionsProblem(total),
  ]
}

function extractDecisionSections(markdown: string): ParsedDecision['sections'] {
  const sections: ParsedDecision['sections'] = {
    context: '',
    decision: '',
    rationale: '',
    alternatives: '',
    consequences: '',
    verification: '',
  }

  const lines = markdown.split(/\r?\n/)
  let currentKey: keyof ParsedDecision['sections'] | null = null
  let currentLines: string[] = []

  function flush(): void {
    if (currentKey) {
      sections[currentKey] = currentLines.join('\n').trim()
    }
    currentKey = null
    currentLines = []
  }

  for (const line of lines) {
    const headingMatch = line.match(/^##\s+(.+)$/)
    if (headingMatch) {
      flush()
      const title = headingMatch[1].trim()
      if (/^context\b/i.test(title)) {
        currentKey = 'context'
      } else if (/^decision\b/i.test(title)) {
        currentKey = 'decision'
      } else if (/^(?:rationale|why)\b/i.test(title)) {
        currentKey = 'rationale'
      } else if (/^(?:alternatives\s+considered|alternatives)\b/i.test(title)) {
        currentKey = 'alternatives'
      } else if (/^consequences\b/i.test(title)) {
        currentKey = 'consequences'
      } else if (/^verification\b/i.test(title)) {
        currentKey = 'verification'
      }
    } else if (currentKey) {
      currentLines.push(line)
    }
  }
  flush()

  return sections
}

const BRIEF_NOTES_FILE_RE = /^(\d{2}[a-z]?-[a-z0-9-]+)\.notes\.md$/
const BRIEF_FILE_RE = /^(\d{2})([a-z]?)-([a-z0-9-]+)\.md$/
const NOTE_KIND_SET = new Set<string>(PHASE_NOTE_KINDS)
const NOTE_BRACKET_KIND_RE = /\[([a-z-]+)\]/i
const NOTE_PREFIX_KIND_RE = /^([a-z-]+)\s*[:—–-]\s*/i
const NOTE_REVISION_RE = /\(\s*r(\d+)\s*\)|\br(\d+)\b/i
const NOTE_DATE_RE = /\b(\d{4}-\d{2}-\d{2})\b/
const NOTE_REF_RE = /\bref:([^\s]+)/
const NOTE_RESOLVED_TAG_RE = /\[resolved\]/i
const NOTE_FENCE_OPEN_RE = /^(`{3,}|~{3,})/
const NOTE_BODY_FENCE_RE = /^(~{4,})note\r?\n([\s\S]*?)\r?\n\1\s*$/
const READ_BRIEF_FIRST_RE = /^read\s+`?[^`\n]+\.md`?\s+first\.?$/i

function parseNoteHeadingMeta(heading: string): {
  kind: PhaseNoteKind
  briefRevision: number | null
  date: string | null
  title: string | null
  ref: string | null
  resolved: boolean
} {
  let rest = heading.trim()
  let kind: PhaseNoteKind = 'progress'
  let ref: string | null = null
  const refMatch = rest.match(NOTE_REF_RE)
  if (refMatch) {
    ref = refMatch[1]!
    rest = rest.replace(refMatch[0], ' ').trim()
  }

  const bracketMatch = rest.match(NOTE_BRACKET_KIND_RE)
  if (bracketMatch && NOTE_KIND_SET.has(bracketMatch[1]!.toLowerCase())) {
    kind = bracketMatch[1]!.toLowerCase() as PhaseNoteKind
    rest = rest.replace(bracketMatch[0], ' ').trim()
  } else {
    const prefixMatch = rest.match(NOTE_PREFIX_KIND_RE)
    if (prefixMatch && NOTE_KIND_SET.has(prefixMatch[1]!.toLowerCase())) {
      kind = prefixMatch[1]!.toLowerCase() as PhaseNoteKind
      rest = rest.slice(prefixMatch[0].length).trim()
    }
  }

  let date: string | null = null
  const dateMatch = rest.match(NOTE_DATE_RE)
  if (dateMatch) {
    date = dateMatch[1]!
    rest = rest.replace(dateMatch[0], ' ').trim()
  }

  let briefRevision: number | null = null
  const revMatch = rest.match(NOTE_REVISION_RE)
  if (revMatch) {
    const parsedRev = parseInt(revMatch[1] ?? revMatch[2] ?? '', 10)
    if (Number.isInteger(parsedRev) && parsedRev >= 1) {
      briefRevision = parsedRev
    }
    rest = rest.replace(revMatch[0], ' ').trim()
  }

  let resolved = false
  if (kind === 'blocker') {
    if (NOTE_RESOLVED_TAG_RE.test(rest)) {
      resolved = true
      rest = rest.replace(NOTE_RESOLVED_TAG_RE, ' ').trim()
    } else if (/^resolved$/i.test(rest)) {
      resolved = true
      rest = ''
    }
  }

  const cleanedTitle = rest
    .replace(/^[:—–·-]+\s*/, '')
    .replace(/\s*[:—–·-]+$/, '')
    .replace(/\s{2,}/g, ' ')
    .trim()

  return {
    kind,
    briefRevision,
    date,
    title: cleanedTitle || null,
    ref,
    resolved,
  }
}

function parseBriefNotesFile(
  path: string,
  briefKey: string,
  content: string
): ParsedBriefNote[] {
  const { body } = parseFrontMatter(content)
  const lines = body.split(/\r?\n/)
  const entries: ParsedBriefNote[] = []
  let currentHeading: string | null = null
  let currentLines: string[] = []
  const preambleLines: string[] = []

  function flush(): void {
    if (currentHeading === null) return
    const meta = parseNoteHeadingMeta(currentHeading)
    const rawBody = currentLines.join('\n').trim()
    // An exported note keeps its text inside one fenced block, so headings in
    // the note never start a new entry; unwrap it.
    const fenced = rawBody.match(NOTE_BODY_FENCE_RE)
    const bodyText = fenced
      ? fenced[2]!
      : meta.title && rawBody
        ? `**${meta.title}**\n\n${rawBody}`
        : rawBody || meta.title || ''
    if (bodyText) {
      entries.push({
        path,
        briefKey,
        kind: meta.kind,
        briefRevision: meta.briefRevision,
        date: meta.date,
        title: meta.title,
        ref: meta.ref,
        resolved: meta.resolved,
        body: bodyText,
      })
    }
    currentHeading = null
    currentLines = []
  }

  let fence: { char: string; length: number } | null = null
  for (const line of lines) {
    // A fenced block (``` or ~~~) is note text: headings inside it are not entries.
    if (fence) {
      const close = line.trim()
      if (
        close.length >= fence.length &&
        close.split('').every((ch) => ch === fence!.char)
      )
        fence = null
      if (currentHeading !== null) currentLines.push(line)
      else preambleLines.push(line)
      continue
    }
    const fenceOpen = line.trim().match(NOTE_FENCE_OPEN_RE)
    if (fenceOpen) {
      fence = { char: fenceOpen[1]![0]!, length: fenceOpen[1]!.length }
      if (currentHeading !== null) currentLines.push(line)
      else preambleLines.push(line)
      continue
    }
    const headingMatch = line.match(/^##\s+(.+)$/)
    if (headingMatch) {
      flush()
      currentHeading = headingMatch[1]!.trim()
      continue
    }
    if (currentHeading !== null) {
      currentLines.push(line)
      continue
    }
    const trimmed = line.trim()
    if (!trimmed) continue
    if (/^#\s+/.test(trimmed)) continue
    if (READ_BRIEF_FIRST_RE.test(trimmed)) continue
    preambleLines.push(line)
  }
  flush()

  if (entries.length === 0) {
    const fallbackBody = preambleLines.join('\n').trim()
    if (fallbackBody) {
      entries.push({
        path,
        briefKey,
        kind: 'progress',
        briefRevision: null,
        date: null,
        title: null,
        ref: null,
        resolved: false,
        body: fallbackBody,
      })
    }
  }

  return entries
}
const DECISION_FILE_RE = /^D(\d{2,10})-([a-z0-9-]+)\.md$/
const REPORT_FILE_RE = /^(.+)-report\.md$/
const WORKER_LINE_RE =
  /^Worker:\s*([^/\n]+?)\s*\/\s*([^/\n]+?)(?:\s*\/\s*([^\n]+))?\s*$/im
const GOAL_KEY_RE = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/
const GOAL_ID_RE = /^ms_\w+$/
const TITLE_ISSUE_KEY_RE = new RegExp(ISSUE_KEY_PATTERN)
const GOAL_LABEL_PATTERN =
  '(?:\\*\\*Goal:\\*\\*|__Goal:__|(?:\\*\\*Goal\\*\\*|__Goal__|Goal)\\s*:)'
const GOAL_LINE_RE = new RegExp(
  `^(?:[-*]\\s+)?${GOAL_LABEL_PATTERN}\\s*(.+)$`,
  'i'
)
const GOAL_SEGMENT_RE = new RegExp(`^${GOAL_LABEL_PATTERN}\\s*(.+)$`, 'i')
const GOAL_TABLE_ROW_RE =
  /^\|\s*(?:\*\*|__)?Goal(?:\*\*|__)?\s*\|\s*([^|\n]+?)\s*(?:\||$)/i
const TABLE_SEPARATOR_RE = /^\|\s*:?-{2,}:?\s*\|/

function stripFencedCodeBlocks(markdown: string): string {
  const lines = markdown.split(/\r?\n/)
  const kept: string[] = []
  let fence: string | null = null
  for (const line of lines) {
    const fenceMatch = line.match(/^\s*(`{3,}|~{3,})/)
    if (fenceMatch) {
      const marker = fenceMatch[1]![0]!
      if (fence === null) {
        fence = marker
      } else if (fence === marker) {
        fence = null
      }
      kept.push('')
      continue
    }
    kept.push(fence === null ? line : '')
  }
  return kept.join('\n')
}

function cleanInlineGoalValue(raw: string): string | null {
  let value = (raw.split(/\s+·\s+/)[0] ?? '').trim()
  while (value.length >= 2) {
    if (
      (value.startsWith('**') && value.endsWith('**') && value.length > 4) ||
      (value.startsWith('__') && value.endsWith('__') && value.length > 4)
    ) {
      value = value.slice(2, -2).trim()
    } else if (
      (value.startsWith('`') && value.endsWith('`') && value.length > 2) ||
      (value.startsWith('*') && value.endsWith('*') && value.length > 2)
    ) {
      value = value.slice(1, -1).trim()
    } else {
      break
    }
  }
  if (!value || !/[A-Za-z0-9]/.test(value)) return null
  return value
}

function parseGoalValue(value: unknown): ParsedGoal | null {
  if (typeof value === 'string') {
    const cleaned = cleanInlineGoalValue(value)
    if (!cleaned) return null
    return GOAL_KEY_RE.test(cleaned)
      ? { key: cleaned, name: null }
      : { key: null, name: cleaned }
  }
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const record = value as Record<string, unknown>
    const key =
      typeof record.key === 'string' ? record.key.trim() || null : null
    const name =
      typeof record.name === 'string' ? record.name.trim() || null : null
    return key || name ? { key, name } : null
  }
  return null
}

function extractPlanGoal(
  body: string,
  frontMatter: Record<string, unknown>
): ParsedGoal | null {
  const lines = stripFencedCodeBlocks(body).split(/\r?\n/)
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!.trim()
    if (!line) continue
    const lineMatch = line.match(GOAL_LINE_RE)
    if (lineMatch) {
      const parsed = parseGoalValue(lineMatch[1])
      if (parsed) return parsed
    }
    if (line.includes('·')) {
      for (const segment of line.split(/\s+·\s+/)) {
        const segMatch = segment.trim().match(GOAL_SEGMENT_RE)
        if (segMatch) {
          const parsed = parseGoalValue(segMatch[1])
          if (parsed) return parsed
        }
      }
    }
    const tableMatch = line.match(GOAL_TABLE_ROW_RE)
    if (tableMatch) {
      const nextLine = lines[i + 1]?.trim() ?? ''
      if (!TABLE_SEPARATOR_RE.test(nextLine)) {
        const parsed = parseGoalValue(tableMatch[1])
        if (parsed) return parsed
      }
    }
  }
  return parseGoalValue(frontMatter.goal)
}

function extractManifestGoal(manifest: unknown): ParsedGoal | null {
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
    return null
  }
  return parseGoalValue((manifest as Record<string, unknown>).goal)
}

function extractManifestIssue(manifest: unknown): string | null {
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
    return null
  }
  const issue = (manifest as Record<string, unknown>).issue
  return typeof issue === 'string' && issue.trim() ? issue.trim() : null
}

function extractTitleIssueKey(title: string): string | null {
  return title.match(TITLE_ISSUE_KEY_RE)?.[0] ?? null
}

const FILE_HEADER_META_KEY_RE =
  /^(?:[-*]\s+)?(?:\*\*)?(?:Project|Issue|Issues\s+delivered|Goal|Plan|Phase|Report|Worker|Related|Depends\s+on|Status)(?:\*\*)?\s*:/i

/**
 * Removes file-only header metadata (`# Title` and leading `Project:`/`Issue:`/
 * `Goal:`/`Phase:`/`Report:`/`Worker:` lines) before the first `## ` heading so
 * stored Plans and Briefs do not repeat record metadata inside `bodyMarkdown`.
 * Leaves markdown unchanged when there are no `## ` sections or no leading H1.
 */
export function stripFileHeaderMetadata(markdown: string): string {
  const lines = markdown.split(/\r?\n/)
  let i = 0
  while (i < lines.length && lines[i]!.trim() === '') i++
  if (i >= lines.length || !/^#\s+/.test(lines[i]!)) return markdown

  const firstH2 = lines.findIndex((line, idx) => idx > i && /^##\s+/.test(line))
  if (firstH2 === -1) return markdown

  const keptPreamble: string[] = []
  for (let idx = i + 1; idx < firstH2; idx++) {
    const raw = lines[idx]!
    const trimmed = raw.trim()
    if (!trimmed) continue
    const segments = trimmed.includes('·')
      ? trimmed.split(/\s+·\s+/)
      : [trimmed]
    const allMeta = segments.every((seg) =>
      FILE_HEADER_META_KEY_RE.test(seg.trim())
    )
    if (allMeta) continue
    keptPreamble.push(raw)
  }

  const rest = lines.slice(firstH2).join('\n').trimStart()
  if (keptPreamble.length === 0) return rest
  return `${keptPreamble.join('\n').trim()}\n\n${rest}`
}

function extractBriefObjective(
  body: string,
  frontMatter: Record<string, unknown>
): string | null {
  if (
    typeof frontMatter.objective === 'string' &&
    frontMatter.objective.trim()
  ) {
    return frontMatter.objective.trim().slice(0, 500)
  }
  const lines = body.split(/\r?\n/)
  const start = lines.findIndex((line) =>
    /^##\s+(?:Objective|Goal)\s*$/i.test(line.trim())
  )
  if (start === -1) return null
  const paragraph: string[] = []
  for (let i = start + 1; i < lines.length; i++) {
    const trimmed = lines[i]!.trim()
    if (/^#{1,6}\s+/.test(trimmed)) break
    if (!trimmed) {
      if (paragraph.length > 0) break
      continue
    }
    if (/^```/.test(trimmed)) break
    paragraph.push(trimmed)
  }
  const joined = paragraph.join(' ').replace(/\s+/g, ' ').trim()
  return joined ? joined.slice(0, 500) : null
}

const SCOPE_PATH_CANDIDATE_RE = /`([^`\n]+)`/g

function extractBriefScopePaths(body: string): string[] {
  const lines = body.split(/\r?\n/)
  const start = lines.findIndex((line) =>
    /^##\s+(?:Scope|Touches|Files\s+you\s+own|Your\s+paths)\b/i.test(
      line.trim()
    )
  )
  if (start === -1) return []
  const seen = new Set<string>()
  const paths: string[] = []
  for (let i = start + 1; i < lines.length; i++) {
    const trimmed = lines[i]!.trim()
    if (/^##\s+/.test(trimmed)) break
    if (!/^[-*]\s+/.test(trimmed)) continue
    for (const match of trimmed.matchAll(SCOPE_PATH_CANDIDATE_RE)) {
      const candidate = match[1]!.replace(/:\d+(?:-\d+)?$/, '')
      if (/^https?:\/\//i.test(candidate)) continue
      // A name in backticks beside a path, such as `decideAdmission`, is no path.
      if (/[\s()]/.test(candidate) || !/[/.]/.test(candidate)) continue
      if (!seen.has(candidate)) {
        seen.add(candidate)
        paths.push(candidate)
        if (paths.length >= 100) return paths
      }
    }
  }
  return paths
}

/**
 * Whether a phase table cell or a stored title names a phase. Issue keys, an
 * empty marker and a path to a Brief do not.
 */
export function isPlanPhaseName(value: string): boolean {
  const text = value.replace(/[*_`]/g, '').trim()
  if (!text || /^(?:none|n\/a|-|–|—)$/i.test(text)) return false
  if (/^(?:\S*\/)?briefs\/\S*$/i.test(text)) return false
  if (/^\[[^\]]*\]\([^)]*briefs\/[^)]*\)$/i.test(text)) return false
  const keys = new RegExp(ISSUE_KEY_PATTERN, 'g')
  if (!keys.test(text)) return true
  return (
    text
      .replace(keys, '')
      .replace(/\b(?:to|and|through)\b|[\s,;&+/()[\].…–—-]/gi, '') !== ''
  )
}

/** The most Issues one range such as `INV-651 to INV-654` links. */
const ISSUE_RANGE_LIMIT = 100

/** Every Issue key of a table cell, with the keys inside each range. */
function issueKeysIn(cell: string): string[] {
  const text = cell.replace(/[*`]/g, '')
  const keys = new Set<string>()
  const range = new RegExp(
    `(${ISSUE_KEY_PATTERN})\\s*(?:to|through|\\.{2,}|…|–|—|-)\\s*(?=(${ISSUE_KEY_PATTERN}))`,
    'g'
  )
  const bounds = [...text.matchAll(range)].map((match) => match.slice(1, 3))
  for (const match of text.matchAll(new RegExp(ISSUE_KEY_PATTERN, 'g'))) {
    const key = match[0]
    keys.add(key)
    const last = bounds.find(([first]) => first === key)?.[1]
    if (!last) continue
    const prefix = key.slice(0, key.lastIndexOf('-') + 1)
    if (!last.startsWith(prefix)) continue
    const start = Number(key.slice(prefix.length))
    const end = Number(last.slice(prefix.length))
    if (end - start >= ISSUE_RANGE_LIMIT) continue
    for (let number = start + 1; number <= end; number++)
      keys.add(`${prefix}${number}`)
  }
  return [...keys]
}

function tableCells(line: string): string[] {
  return line
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((cell) => cell.trim())
}

type PhaseColumns = { phase: number; name: number; issue: number }

/** Columns by their headings; null without a usable heading row. */
function phaseColumns(heading: string[]): PhaseColumns | null {
  const titles = heading.map((cell) => cell.replace(/[*_`]/g, '').trim())
  const find = (pattern: RegExp) =>
    titles.findIndex((title) => pattern.test(title))
  const phase = find(/^phase$/i)
  if (phase === -1) return null
  return { phase, name: find(/^(?:name|title)$/i), issue: find(/^issues?$/i) }
}

function extractPlanPhases(body: string): {
  names: Record<number, string>
  issueKeys: Record<number, string[]>
} {
  const names: Record<number, string> = {}
  const issueKeys: Record<number, string[]> = {}
  const lines = stripFencedCodeBlocks(body)
    .split(/\r?\n/)
    .map((line) => line.trim())
  const start = lines.findIndex((line) =>
    /^##\s+(?:Phases|Implementation\s+phases)\b/i.test(line)
  )
  if (start === -1) return { names, issueKeys }
  let columns: PhaseColumns | null = null
  for (let i = start + 1; i < lines.length; i++) {
    const line = lines[i]!
    if (/^##\s+/.test(line)) break
    if (!line.startsWith('|') || TABLE_SEPARATOR_RE.test(line)) continue
    const cells = tableCells(line)
    if (TABLE_SEPARATOR_RE.test(lines[i + 1] ?? '')) {
      columns = phaseColumns(cells)
      continue
    }
    if (cells.length < 2) continue
    const phaseCell = cells[columns?.phase ?? 0] ?? ''
    const match = phaseCell.match(/^(?:Phase\s+)?(\d+)(?:\s+(.+))?$/i)
    if (!match) continue
    const number = Number.parseInt(match[1]!, 10)
    if (!Number.isInteger(number) || number < 1) continue

    const named = columns ? cells[columns.name] : cells[1]
    const candidate = match[2]?.trim() || named || ''
    const name = candidate.replace(/^[*_`]+|[*_`]+$/g, '').trim()
    if (!names[number] && isPlanPhaseName(name)) names[number] = name

    const keys = issueKeysIn((columns && cells[columns.issue]) || '')
    if (keys.length)
      issueKeys[number] = [...new Set([...(issueKeys[number] ?? []), ...keys])]
  }
  return { names, issueKeys }
}

type RawBrief = Omit<ParsedBrief, 'parentKey'> & {
  explicitParent: string | null
}

export function parsePlanningFolder(
  files: readonly FolderFile[]
): ParsedFolder {
  let plan: ParsedFolder['plan'] = null
  let planGoal: ParsedGoal | null = null
  let manifest: ParsedFolder['manifest'] = null
  const rawBriefs: RawBrief[] = []
  const notes: ParsedBriefNote[] = []
  const decisions: ParsedDecision[] = []
  const reports: ParsedReport[] = []
  const documents: ParsedDocument[] = []
  let skippedTools = 0
  const problems: ParsedFolder['problems'] = []

  for (const file of files) {
    const normPath = file.path.replace(/\\/g, '/').replace(/^\.?\//, '')

    // tools/ is ignored
    if (normPath.startsWith('tools/') || normPath === 'tools') {
      skippedTools++
      continue
    }

    if (normPath === 'plan.md') {
      const { frontMatter, body } = parseFrontMatter(file.content)
      const headingMatch = body.match(/^#\s+(.+)$/m)
      const title =
        (typeof frontMatter.title === 'string' && frontMatter.title.trim()) ||
        (headingMatch ? headingMatch[1].trim() : 'Plan')
      const phases = extractPlanPhases(body)
      plan = {
        title,
        body,
        ...(Object.keys(phases.names).length > 0
          ? { phaseNames: phases.names }
          : {}),
        ...(Object.keys(phases.issueKeys).length > 0
          ? { phaseIssueKeys: phases.issueKeys }
          : {}),
      }
      planGoal = extractPlanGoal(body, frontMatter)
      continue
    }

    if (normPath === 'manifest.json') {
      try {
        manifest = JSON.parse(file.content)
      } catch (err: unknown) {
        problems.push({
          path: normPath,
          message: err instanceof Error ? err.message : String(err),
        })
      }
      continue
    }

    if (normPath.startsWith('briefs/') || normPath.startsWith('chunks/')) {
      const fileName = normPath.split('/').pop()!
      const notesMatch = fileName.match(BRIEF_NOTES_FILE_RE)
      if (notesMatch) {
        notes.push(
          ...parseBriefNotesFile(normPath, notesMatch[1]!, file.content)
        )
        continue
      }
      const match = fileName.match(BRIEF_FILE_RE)
      if (!match) {
        problems.push({
          path: normPath,
          message:
            'Brief file name must be NN-slug.md, NNa-slug.md, or NN-slug.notes.md.',
        })
        continue
      }

      const { frontMatter, body } = parseFrontMatter(file.content)
      const key = fileName.slice(0, -3)
      const number = parseInt(match[1], 10)
      const letter = match[2] ? match[2] : null
      const slug = match[3]
      const isSharedRules = number === 0 && slug === 'shared-rules'

      const headingMatch = body.match(/^#\s+(.+)$/m)
      const frontMatterTitle =
        typeof frontMatter.title === 'string' ? frontMatter.title.trim() : ''
      const title =
        frontMatterTitle || (headingMatch ? headingMatch[1].trim() : '')

      const size = parseBriefSize(frontMatter.size)
      const objective = extractBriefObjective(body, frontMatter)
      const explicitParent =
        frontMatter.parent != null ? String(frontMatter.parent).trim() : null
      const parentSections = toStringArray(frontMatter.parentSections)
      const frontMatterScopePaths = toStringArray(frontMatter.scopePaths)
      const scopePaths =
        frontMatterScopePaths.length > 0
          ? frontMatterScopePaths
          : extractBriefScopePaths(body)
      const forbiddenPaths = toStringArray(frontMatter.forbiddenPaths)
      const dependsOn = toStringArray(frontMatter.dependsOn)

      rawBriefs.push({
        path: normPath,
        key,
        number,
        letter,
        slug,
        title,
        objective,
        size,
        explicitParent,
        parentSections,
        scopePaths,
        forbiddenPaths,
        dependsOn,
        isSharedRules,
        body,
      })
      continue
    }

    if (normPath.startsWith('decisions/')) {
      const fileName = normPath.split('/').pop()!
      const match = fileName.match(DECISION_FILE_RE)
      if (match) {
        const number = parseInt(match[1], 10)
        const { frontMatter, body, unreadable } = parseFrontMatter(file.content)
        if (unreadable)
          problems.push({
            path: normPath,
            message:
              'The front matter could not be read, so its status, phases and supersedes are not applied. Correct the YAML and import again.',
          })
        const sourceMatch =
          typeof frontMatter.id === 'string'
            ? /^(?:D|#)(\d{2,10})$/i.exec(frontMatter.id.trim())
            : null
        const sourceNumber = sourceMatch ? Number(sourceMatch[1]) : number
        const recordId =
          typeof frontMatter.recordId === 'string'
            ? frontMatter.recordId.trim()
            : null

        const headingMatch = body.match(/^#\s+(.+)$/m)
        const rawTitle = headingMatch ? headingMatch[1].trim() : ''
        const title = rawTitle
          .replace(/^(?:D|#)\d{1,10}(?:\s*[:—–-]\s*|\s+)/i, '')
          .trim()

        const { status, open, unknownWord } = readDecisionStatus(
          decisionStatusText(frontMatter, body)
        )
        if (unknownWord !== undefined)
          problems.push({
            path: normPath,
            message: `The status word "${unknownWord}" was not understood, so the Decision is imported as proposed. Use proposed, agreed, open, accepted, rejected or superseded.`,
          })
        const { phases, unknown } = readDecisionPhases(frontMatter.phases)
        for (const value of unknown)
          problems.push({
            path: normPath,
            message: `"${value}" in phases was not understood. Use a phase number, a list of numbers or all.`,
          })

        let supersedes: number | null = null
        if (typeof frontMatter.supersedes === 'number') {
          supersedes = frontMatter.supersedes
        } else if (typeof frontMatter.supersedes === 'string') {
          const numMatch = frontMatter.supersedes.match(/\d+/)
          supersedes = numMatch ? parseInt(numMatch[0], 10) : null
        }

        const sections = extractDecisionSections(body)

        decisions.push({
          path: normPath,
          number,
          ...(sourceNumber !== number ? { sourceNumber } : {}),
          ...(recordId ? { recordId } : {}),
          title,
          status,
          ...(open || /^\s*OPEN:/.test(title)
            ? { kind: 'open-question' as const }
            : {}),
          phases,
          supersedes,
          body,
          sections,
        })
      }
      continue
    }

    if (normPath.startsWith('reports/')) {
      const fileName = normPath.split('/').pop()!
      const match = fileName.match(REPORT_FILE_RE)
      if (match) {
        const briefKey = match[1]
        const { frontMatter, body } = parseFrontMatter(file.content)

        let status: ParsedReport['status'] = 'unknown'
        const fmStatus =
          typeof frontMatter.status === 'string'
            ? frontMatter.status.trim().toLowerCase()
            : null
        if (
          fmStatus === 'complete' ||
          fmStatus === 'partial' ||
          fmStatus === 'blocked' ||
          fmStatus === 'unknown'
        ) {
          status = fmStatus
        } else {
          const statusLine = body.match(
            /^Status:\s*(complete|partial|blocked)/im
          )
          if (statusLine) {
            status = statusLine[1].toLowerCase() as ParsedReport['status']
          }
        }

        let worker: ParsedReport['worker'] = null
        if (
          frontMatter.worker &&
          typeof frontMatter.worker === 'object' &&
          !Array.isArray(frontMatter.worker)
        ) {
          const w = frontMatter.worker as Record<string, unknown>
          worker = {
            harness: String(w.harness ?? ''),
            account: w.account != null ? String(w.account) : null,
            model: String(w.model ?? ''),
            effort: w.effort != null ? String(w.effort) : null,
          }
        } else {
          const workerMatch = body.match(WORKER_LINE_RE)
          if (workerMatch) {
            worker = {
              harness: workerMatch[1].trim(),
              account: null,
              model: workerMatch[2].trim(),
              effort: workerMatch[3] ? workerMatch[3].trim() : null,
            }
          }
        }

        let attempt = 1
        if (
          frontMatter.attempt != null &&
          !Number.isNaN(Number(frontMatter.attempt))
        ) {
          attempt = Number(frontMatter.attempt)
        }

        const result =
          frontMatter.result != null ? String(frontMatter.result) : null
        const started = toIsoOrString(frontMatter.started)
        const ended = toIsoOrString(frontMatter.ended)

        reports.push({
          path: normPath,
          briefKey,
          status,
          result,
          worker,
          attempt,
          started,
          ended,
          body,
          reviews: parseOrchestratorReviews(body),
        })
      }
      continue
    }

    const heading = file.content.match(/^#{1,6}\s+(.+?)\s*#*\s*$/m)
    const name = normPath.split('/').pop() ?? normPath
    documents.push({
      path: normPath,
      content: file.content,
      kind: planDocumentKindForPath(normPath),
      title: heading?.[1].trim() || name.replace(/\.[^.]+$/, ''),
    })
  }

  // Check for duplicate parentless briefs sharing a phase number.
  // Never guess a winner by path order: an ambiguous phase is refused as a whole
  // so import never overwrites or drops the Brief already stored for that phase.
  const parentlessByPhase = new Map<number, RawBrief[]>()
  for (const b of rawBriefs) {
    if (b.isSharedRules || b.letter !== null || b.explicitParent) continue
    const list = parentlessByPhase.get(b.number) ?? []
    list.push(b)
    parentlessByPhase.set(b.number, list)
  }
  const primaryPhaseBriefs = new Map<number, RawBrief>()
  const duplicatePhaseNumbers = new Set<number>()
  const duplicatePhasePaths = new Set<string>()
  for (const [phaseNumber, group] of [...parentlessByPhase.entries()].sort(
    ([a], [b]) => a - b
  )) {
    if (group.length === 1) {
      primaryPhaseBriefs.set(phaseNumber, group[0]!)
      continue
    }
    duplicatePhaseNumbers.add(phaseNumber)
    const sorted = [...group].sort((a, b) => a.path.localeCompare(b.path))
    const nn = String(phaseNumber).padStart(2, '0')
    const listed = sorted.map((b) => b.path).join(', ')
    for (const b of sorted) {
      duplicatePhasePaths.add(b.path)
      problems.push({
        path: b.path,
        message: `Phase ${nn} has more than one top-level brief (${listed}). One Brief per phase is allowed; keep one file and use child briefs (${nn}a-slug.md) for splits.`,
      })
    }
  }

  // Resolve parentKey for briefs
  const briefs: ParsedBrief[] = []
  for (const b of rawBriefs) {
    if (duplicatePhasePaths.has(b.path)) continue
    let parentKey: string | null = null
    if (b.explicitParent) {
      parentKey = b.explicitParent
    } else if (b.letter !== null) {
      const parentBrief = primaryPhaseBriefs.get(b.number)
      if (parentBrief) {
        parentKey = parentBrief.key
      } else if (duplicatePhaseNumbers.has(b.number)) {
        problems.push({
          path: b.path,
          message: `Child brief parent is ambiguous because phase ${String(b.number).padStart(2, '0')} has duplicate top-level briefs.`,
        })
        continue
      } else {
        problems.push({
          path: b.path,
          message: 'Child brief has no parent phase brief.',
        })
      }
    }
    const parsedBrief: Omit<RawBrief, 'explicitParent'> = {
      path: b.path,
      key: b.key,
      number: b.number,
      letter: b.letter,
      slug: b.slug,
      title: b.title,
      objective: b.objective,
      size: b.size,
      parentSections: b.parentSections,
      scopePaths: b.scopePaths,
      forbiddenPaths: b.forbiddenPaths,
      dependsOn: b.dependsOn,
      isSharedRules: b.isSharedRules,
      body: b.body,
    }
    briefs.push({ ...parsedBrief, parentKey })
  }

  // Sort
  briefs.sort((a, b) => {
    if (a.number !== b.number) {
      return a.number - b.number
    }
    if (a.letter === null && b.letter !== null) return -1
    if (a.letter !== null && b.letter === null) return 1
    if (a.letter !== null && b.letter !== null) {
      const cmp = a.letter.localeCompare(b.letter)
      if (cmp !== 0) return cmp
    }
    return a.slug.localeCompare(b.slug)
  })

  const { kept, duplicates } = separateDuplicateDecisions(decisions)
  for (const { path, firstPath } of duplicates)
    problems.push({
      path,
      message: `${firstPath} already has this Decision number, so this file is not imported. Give it its own number.`,
    })
  kept.sort((a, b) => a.number - b.number)
  reports.sort((a, b) => a.briefKey.localeCompare(b.briefKey))
  documents.sort((a, b) => a.path.localeCompare(b.path))

  const goal = extractManifestGoal(manifest) ?? planGoal
  const issueKey =
    extractManifestIssue(manifest) ??
    (plan ? extractTitleIssueKey(plan.title) : null)

  return {
    plan,
    goal,
    issueKey,
    briefs,
    notes,
    decisions: kept,
    duplicateDecisions: duplicates,
    reports,
    documents,
    skippedTools,
    manifest,
    problems,
  }
}

/**
 * Two files with one number would share one record. The number is the one in
 * the file name and the one its `id` states; a file that states another number
 * than its name was renumbered, so its record exists and it goes first.
 */
function separateDuplicateDecisions(decisions: readonly ParsedDecision[]) {
  const byNumber = new Map<number, string>()
  const byIdentity = new Map<number, string>()
  const kept: ParsedDecision[] = []
  const duplicates: ParsedFolder['duplicateDecisions'] = []
  const ordered = [...decisions].sort(
    (a, b) =>
      Number(b.sourceNumber !== undefined) -
        Number(a.sourceNumber !== undefined) || a.path.localeCompare(b.path)
  )
  for (const decision of ordered) {
    const identity = decision.sourceNumber ?? decision.number
    const firstPath =
      byNumber.get(decision.number) ?? byIdentity.get(identity) ?? null
    if (firstPath !== null) {
      duplicates.push({ path: decision.path, firstPath })
      continue
    }
    byNumber.set(decision.number, decision.path)
    byIdentity.set(identity, decision.path)
    kept.push(decision)
  }
  return { kept, duplicates }
}

export function planImportGoal(
  parsed: ParsedFolder,
  override?: string
): ParsedGoal | null {
  const input = override?.trim()
  return input
    ? { key: GOAL_KEY_RE.test(input) ? input : null, name: input }
    : parsed.goal
}

/**
 * The name of the Goal an import creates when no Goal matches `goal`, or null
 * when the value can only name an existing Goal: a key or an ID.
 */
export function planImportNewGoalName(goal: ParsedGoal | null): string | null {
  const name = goal?.name?.trim()
  if (!name || GOAL_KEY_RE.test(name) || GOAL_ID_RE.test(name)) return null
  return name.slice(0, 100)
}

export function checkPlanningFolderWriting(
  parsed: ParsedFolder,
  candidates: { createIssue: boolean; newGoalName: string | null }
) {
  return [
    ...(candidates.createIssue && parsed.plan
      ? checkRecordWriting('issue', { title: parsed.plan.title }).map(
          (finding) => ({ path: 'plan.md', ...finding })
        )
      : []),
    ...(candidates.newGoalName
      ? checkRecordWriting('goal', { title: candidates.newGoalName }).map(
          (finding) => ({ path: 'plan.md#goal', ...finding })
        )
      : []),
    ...parsed.briefs.flatMap((brief) =>
      checkRecordWriting('brief', {
        title: brief.title,
        description: stripFileHeaderMetadata(brief.body),
        summary: brief.objective,
      }).map((finding) => ({ path: brief.path, ...finding }))
    ),
  ]
}

/** The folder name for an import whose files were passed without one: a slug of the plan's heading. */
export function planFolderName(files: readonly FolderFile[]): string {
  const plan = files.find((file) => file.path === 'plan.md')
  const heading = plan?.content.match(/^#\s+(.+)$/m)?.[1] ?? ''
  const slug = heading
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/, '')
  return slug || 'import'
}

/** The summary printed by the CLI and returned by the MCP tool (runtime-text.md section 7). */
export function formatPlanImportSummary(
  folder: string,
  items: readonly {
    path: string
    action: string
    reason?: string
    decisionNumber?: number
    phases?: { added: readonly number[]; removed: readonly number[] }
  }[],
  problems: readonly { path: string; message: string }[] = [],
  documentResult?: {
    documents: {
      created: number
      updated: number
      unchanged: number
      notUploaded: readonly { path: string; reason: string }[]
    }
    skippedTools: number
    dryRun?: boolean
  }
): string {
  const count = (action: string) =>
    items.filter((item) => item.action === action).length
  const preview = documentResult?.dryRun === true
  const lines = [
    preview
      ? `Dry run for ${folder}: would create ${count('created')}, update ${count('updated')}, leave ${count('unchanged')} unchanged, and stage ${count('staged')}; ${count('conflict')} conflicts. No changes were applied.`
      : `Imported ${folder}: ${count('created')} created, ${count('updated')} updated, ${count('unchanged')} unchanged, ${count('staged')} staged, ${count('conflict')} conflicts.`,
  ]
  if (documentResult) {
    const { documents, skippedTools } = documentResult
    lines.push(
      preview
        ? `Documents: would create ${documents.created}, update ${documents.updated}, and leave ${documents.unchanged} unchanged.`
        : `Documents: ${documents.created} new, ${documents.updated} updated, ${documents.unchanged} unchanged.`
    )
    lines.push(`Skipped: ${skippedTools} files under tools/.`)
    for (const entry of documents.notUploaded)
      lines.push(`Not uploaded: ${entry.path}. ${entry.reason}`)
  }
  for (const item of items) {
    if (item.action === 'conflict') {
      lines.push(`conflict: ${item.path}: ${item.reason ?? ''}`)
    }
  }
  for (const item of items) {
    if (item.action === 'staged') {
      lines.push(`staged: ${item.path}: ${item.reason ?? ''}`)
    }
  }
  for (const item of items) {
    if (item.decisionNumber !== undefined) {
      lines.push(
        `Decision #${String(item.decisionNumber).padStart(4, '0')} · ${item.path}`
      )
    }
  }
  for (const item of items) {
    if (!item.phases) continue
    const changes = (
      [
        ['added', item.phases.added],
        ['removed', item.phases.removed],
      ] as const
    )
      .filter(([, numbers]) => numbers.length > 0)
      .map(([change, numbers]) => `${change} ${numbers.join(', ')}`)
    lines.push(`phases: ${item.path}: ${changes.join('; ')}`)
  }
  for (const problem of problems) {
    lines.push(`problem: ${problem.path}: ${problem.message}`)
  }
  return lines.join('\n')
}
