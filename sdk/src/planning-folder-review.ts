import {
  FINDING_CATEGORIES,
  FINDING_CAUSES,
  FINDING_SEVERITIES,
  type FindingCategory,
  type FindingCause,
  type FindingSeverity,
  type ReviewVerdict,
} from './types/reviews.js'

export type ParsedFinding = {
  label: string
  title: string
  severity: FindingSeverity
  category: FindingCategory
  cause: FindingCause
  evidence: string[]
  requiredFix: string
  sourceExecution?: string
  correctionTask?: string
  correctiveAttempt?: string
  revision?: string
  expected?: string
  relatedReport?: string
  verification?: string
}

export type ParsedCorrection = {
  label: string
  addresses: string[]
  worker: string
  status: 'planned' | 'done' | 'verified'
  sourceExecution?: string
  correctionTask?: string
  correctiveAttempt?: string
  revision?: string
  expected?: string
  relatedReport?: string
  verification?: string
}

export type ParsedReview = {
  attempt: number
  verdict: ReviewVerdict
  summary: string
  findings: ParsedFinding[]
  corrections: ParsedCorrection[]
  problems: string[]
}

const ORCHESTRATOR_REVIEW_HEADING_RE =
  /^##\s+Orchestrator\s+review(?:\s*\(\s*attempt\s+(\d+)\s*\))?\s*$/i
const LEVEL_1_OR_2_HEADING_RE = /^#{1,2}\s+\S/
const SUBSECTION_HEADING_RE = /^###\s+(.+?)\s*$/
const VERDICT_LINE_RE = /^(?:[-*]\s*)?(?:\*\*)?Verdict(?:\*\*)?:\s*(.+)$/i

const FINDING_LABEL_TITLE_RE = /^(?:[-*]\s*)?(F\d+)\s*(?:—|–|-|:)\s*(.+)$/i
const CORRECTION_LABEL_RE =
  /^(?:[-*]\s*)?(C\d+)\s*(?:—|–|-|:)\s*addresses\s+(.+)$/i

const OPTIONAL_FIELD_RES: ReadonlyArray<{
  key:
    | 'sourceExecution'
    | 'correctionTask'
    | 'correctiveAttempt'
    | 'revision'
    | 'expected'
    | 'relatedReport'
    | 'verification'
  re: RegExp
  stripTicks: boolean
}> = [
  {
    key: 'sourceExecution',
    re: /^(?:[-*]\s*)?Source execution:\s*(.+)$/i,
    stripTicks: true,
  },
  {
    key: 'correctionTask',
    re: /^(?:[-*]\s*)?Correction task:\s*(.+)$/i,
    stripTicks: true,
  },
  {
    key: 'correctiveAttempt',
    re: /^(?:[-*]\s*)?Corrective attempt:\s*(.+)$/i,
    stripTicks: true,
  },
  {
    key: 'revision',
    re: /^(?:[-*]\s*)?Revision:\s*(.+)$/i,
    stripTicks: true,
  },
  {
    key: 'expected',
    re: /^(?:[-*]\s*)?Expected:\s*(.+)$/i,
    stripTicks: false,
  },
  {
    key: 'relatedReport',
    re: /^(?:[-*]\s*)?Related report:\s*(.+)$/i,
    stripTicks: true,
  },
  {
    key: 'verification',
    re: /^(?:[-*]\s*)?Verification:\s*(.+)$/i,
    stripTicks: true,
  },
]

const EVIDENCE_LINE_RE = /^(?:[-*]\s*)?Evidence:\s*(.+)$/i
const REQUIRED_FIX_LINE_RE = /^(?:[-*]\s*)?Required fix:\s*(.+)$/i
const TRAILING_NOTE_LINE_RE = /^(?:Checks|Notes(?:\s+for\s+later\s+briefs)?):/i

function stripSurroundingBackticks(value: string): string {
  const trimmed = value.trim()
  if (trimmed.startsWith('`') && trimmed.endsWith('`') && trimmed.length >= 2) {
    return trimmed.slice(1, -1).trim()
  }
  return trimmed
}

export function mapReviewVerdict(raw: string): ReviewVerdict {
  const normalized = raw
    .trim()
    .replace(/\.$/, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
  if (normalized === 'accepted' || normalized === 'accepted with fixes') {
    return 'accepted'
  }
  if (
    normalized === 'needs continuation' ||
    normalized === 'changes requested' ||
    normalized === 'changes_requested'
  ) {
    return 'changes_requested'
  }
  if (normalized === 'blocked') {
    return 'blocked'
  }
  return 'inconclusive'
}

function parseEvidenceItems(raw: string): string[] {
  const trimmed = raw.trim().replace(/\.$/, '').trim()
  if (!trimmed) return []

  const parts = trimmed
    .split(/,\s*/)
    .map((p) => p.trim())
    .filter(Boolean)
  const allLookLikePathsOrBackticked =
    parts.length > 1 &&
    parts.every(
      (p) =>
        (p.startsWith('`') && p.endsWith('`')) ||
        (!/\s/.test(p) && (p.includes('/') || /\.[a-z0-9]{1,10}$/i.test(p)))
    )

  if (allLookLikePathsOrBackticked) {
    return parts.map(stripSurroundingBackticks).filter(Boolean)
  }

  return [stripSurroundingBackticks(trimmed)]
}

function matchOptionalField(line: string): {
  key: (typeof OPTIONAL_FIELD_RES)[number]['key']
  value: string
} | null {
  for (const spec of OPTIONAL_FIELD_RES) {
    const match = line.match(spec.re)
    if (match) {
      const rawVal = match[1].trim()
      return {
        key: spec.key,
        value: spec.stripTicks ? stripSurroundingBackticks(rawVal) : rawVal,
      }
    }
  }
  return null
}

function parseFindingHeaderLine(
  line: string,
  problems: string[]
): ParsedFinding | null {
  const segments = line.split(/\s*·\s*/)
  if (segments.length < 3) {
    problems.push(`Malformed finding line: ${line}`)
    return null
  }

  const labelMatch = segments[0].match(FINDING_LABEL_TITLE_RE)
  if (!labelMatch) {
    problems.push(`Malformed finding line: ${line}`)
    return null
  }

  const label = labelMatch[1].toUpperCase()
  const title = labelMatch[2].trim()
  if (!title) {
    problems.push(`Malformed finding line: ${line}`)
    return null
  }

  // Extract inline Required fix: and Evidence: from the final segment if present
  const lastIdx = segments.length - 1
  let lastSegment = segments[lastIdx].trim()
  let inlineRequiredFix = ''
  let inlineEvidence: string[] = []

  const reqFixMatch = lastSegment.match(/(?:[.;]\s*|\s+)Required fix:\s*(.+)$/i)
  if (reqFixMatch && reqFixMatch.index !== undefined) {
    inlineRequiredFix = reqFixMatch[1].trim()
    lastSegment = lastSegment.slice(0, reqFixMatch.index).trim()
  }

  const evMatch = lastSegment.match(/(?:[.;]\s*|\s+)Evidence:\s*(.+)$/i)
  if (evMatch && evMatch.index !== undefined) {
    inlineEvidence = parseEvidenceItems(evMatch[1])
    lastSegment = lastSegment.slice(0, evMatch.index).trim()
  }

  segments[lastIdx] = lastSegment

  const rawSeverity = segments[1].trim().toLowerCase()
  if (!(FINDING_SEVERITIES as readonly string[]).includes(rawSeverity)) {
    problems.push(
      `Invalid finding severity "${segments[1].trim()}" on ${label}.`
    )
    return null
  }
  const severity = rawSeverity as FindingSeverity

  const rawCategory = segments[2].trim()
  const normalizedCategory = rawCategory.toLowerCase().replace(/[\s_]+/g, '-')
  let category: FindingCategory
  if ((FINDING_CATEGORIES as readonly string[]).includes(normalizedCategory)) {
    category = normalizedCategory as FindingCategory
  } else {
    category = 'maintainability'
    problems.push(
      `Unknown finding category "${rawCategory}" on ${label}; defaulted to maintainability.`
    )
  }

  let cause: FindingCause = 'unknown'
  if (segments.length >= 4 && segments[3].trim()) {
    const rawCauseSegment = segments[3]
      .trim()
      .replace(/^cause:\s*/i, '')
      .replace(/\s*\(.*\)\s*$/, '')
      .trim()
    const normalizedCause = rawCauseSegment.toLowerCase().replace(/[\s-]+/g, '_')
    if ((FINDING_CAUSES as readonly string[]).includes(normalizedCause)) {
      cause = normalizedCause as FindingCause
    }
  }

  return {
    label,
    title,
    severity,
    category,
    cause,
    evidence: inlineEvidence,
    requiredFix: inlineRequiredFix,
  }
}

function parseCorrectionHeaderLine(
  line: string,
  problems: string[]
): ParsedCorrection | null {
  const segments = line.split(/\s*·\s*/)
  if (segments.length < 3) {
    problems.push(`Malformed correction line: ${line}`)
    return null
  }

  const labelMatch = segments[0].match(CORRECTION_LABEL_RE)
  if (!labelMatch) {
    problems.push(`Malformed correction line: ${line}`)
    return null
  }

  const label = labelMatch[1].toUpperCase()
  const addressesRaw = labelMatch[2].trim()
  const addresses = Array.from(
    new Set(
      (addressesRaw.match(/F\d+/gi) ?? []).map((item) => item.toUpperCase())
    )
  )
  if (addresses.length === 0) {
    problems.push(`Correction ${label} does not name any findings.`)
    return null
  }

  const worker = segments[1].trim()
  const statusSegment = segments.slice(2).join(' ').toLowerCase()
  let status: ParsedCorrection['status']
  if (/\bverified\b/.test(statusSegment)) {
    status = 'verified'
  } else if (/\bdone\b/.test(statusSegment)) {
    status = 'done'
  } else if (/\bplanned\b/.test(statusSegment)) {
    status = 'planned'
  } else {
    problems.push(
      `Invalid correction status "${segments[2].trim()}" on ${label}.`
    )
    return null
  }

  return {
    label,
    addresses,
    worker,
    status,
  }
}

export function parseOrchestratorReviews(reportBody: string): ParsedReview[] {
  const lines = reportBody.split(/\r?\n/)
  const sections: Array<{ attempt: number; lines: string[] }> = []
  let currentSection: { attempt: number; lines: string[] } | null = null
  let fallbackAttempt = 0

  for (const line of lines) {
    const reviewHeading = line.match(ORCHESTRATOR_REVIEW_HEADING_RE)
    if (reviewHeading) {
      fallbackAttempt += 1
      const attempt = reviewHeading[1]
        ? parseInt(reviewHeading[1], 10)
        : fallbackAttempt
      currentSection = { attempt, lines: [] }
      sections.push(currentSection)
      continue
    }

    if (currentSection && LEVEL_1_OR_2_HEADING_RE.test(line)) {
      currentSection = null
      continue
    }

    if (currentSection) {
      currentSection.lines.push(line)
    }
  }

  return sections.map((section) => {
    let verdict: ReviewVerdict = 'inconclusive'
    let hasVerdictLine = false
    const summaryLines: string[] = []
    const findings: ParsedFinding[] = []
    const corrections: ParsedCorrection[] = []
    const problems: string[] = []

    let mode: 'summary' | 'findings' | 'corrections' = 'summary'
    let currentFinding: ParsedFinding | null = null
    let currentCorrection: ParsedCorrection | null = null

    for (const rawLine of section.lines) {
      const line = rawLine.trim()
      if (!line) continue

      const subMatch = line.match(SUBSECTION_HEADING_RE)
      if (subMatch) {
        const subTitle = subMatch[1].trim().toLowerCase()
        currentFinding = null
        currentCorrection = null
        if (subTitle === 'findings') {
          mode = 'findings'
        } else if (subTitle === 'corrections') {
          mode = 'corrections'
        } else {
          mode = 'summary'
        }
        continue
      }

      if (!hasVerdictLine) {
        const verdictMatch = line.match(VERDICT_LINE_RE)
        if (verdictMatch) {
          verdict = mapReviewVerdict(verdictMatch[1])
          hasVerdictLine = true
          continue
        }
      }

      if (mode === 'findings') {
        const evMatch = line.match(EVIDENCE_LINE_RE)
        if (evMatch && currentFinding) {
          currentFinding.evidence.push(...parseEvidenceItems(evMatch[1]))
          continue
        }

        const reqFixMatch = line.match(REQUIRED_FIX_LINE_RE)
        if (reqFixMatch && currentFinding) {
          currentFinding.requiredFix = reqFixMatch[1].trim()
          continue
        }

        const optField = matchOptionalField(line)
        if (optField && currentFinding) {
          currentFinding[optField.key] = optField.value
          continue
        }

        if (TRAILING_NOTE_LINE_RE.test(line)) {
          currentFinding = null
          summaryLines.push(line)
          continue
        }

        const parsedFinding = parseFindingHeaderLine(line, problems)
        if (parsedFinding) {
          findings.push(parsedFinding)
          currentFinding = parsedFinding
        } else {
          currentFinding = null
        }
        continue
      }

      if (mode === 'corrections') {
        const optField = matchOptionalField(line)
        if (optField && currentCorrection) {
          currentCorrection[optField.key] = optField.value
          continue
        }

        if (TRAILING_NOTE_LINE_RE.test(line)) {
          currentCorrection = null
          summaryLines.push(line)
          continue
        }

        const parsedCorrection = parseCorrectionHeaderLine(line, problems)
        if (parsedCorrection) {
          corrections.push(parsedCorrection)
          currentCorrection = parsedCorrection
        } else {
          currentCorrection = null
        }
        continue
      }

      summaryLines.push(line)
    }

    return {
      attempt: section.attempt,
      verdict,
      summary: summaryLines.join('\n').trim(),
      findings,
      corrections,
      problems,
    }
  })
}
