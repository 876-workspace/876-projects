import {
  DOCS_CHANGE_NOTE_PHRASES,
  isDocsPlaceholder,
  type DocsUnitWarning,
  type SoftwareProfile,
} from '@876/projects/contracts'

export function requiresEntityBinding(mode: string, ancestorTitles: string[]) {
  return (
    ['reference', 'architecture', 'runbook'].includes(mode) ||
    ancestorTitles.some((title) =>
      /^(?:api reference|reference|product|product features?|features|developer|operations|system architecture)$/i.test(
        title.trim()
      )
    )
  )
}

/**
 * Content contracts and deterministic anti-pollution lint for Docs patches.
 *
 * The single table drives profile section keys and the documentation patch lint,
 * so the two cannot drift: `docs.content-contracts.test.ts` fails when a
 * profile section key lacks a contract or drops a hard pattern.
 *
 * Severity is profile-aware by construction. Obvious work-artifact
 * structures (task lists, plan/report headings) are hard rejects in every
 * documentation mode. Softer signals (first-person narration, issue refs,
 * time-relative words, change narration, delivery deixis) only warn,
 * because changelogs, migration guides, troubleshooting and historical
 * architecture notes use them legitimately.
 */

export const HARD_PATTERN_CODES = [
  'task-list',
  'work-heading',
  'report-heading',
] as const
export type HardPatternCode = (typeof HARD_PATTERN_CODES)[number]

export const SOFT_PATTERN_CODES = [
  'delivery-deixis',
  'first-person',
  'change-narration',
  'issue-ref',
  'time-relative',
  'new-content',
] as const
export type SoftPatternCode = (typeof SOFT_PATTERN_CODES)[number]

export type PatternCode = HardPatternCode | SoftPatternCode

type Pattern = {
  code: PatternCode
  test: RegExp
  message: string
}

const HEADING = String.raw`(?:#{1,6}\s*)?(?:\d+[.)]\s+)?(?:\*\*)?`
const HEADING_END = String.raw`(?:\*\*)?\s*(?:\([^\n)]*\))?\s*(?:[:—–-].*)?\s*`

/** Work-artifact structures. Matches reject the patch in every mode. */
const HARD_PATTERNS: Array<Pattern & { code: HardPatternCode }> = [
  {
    code: 'task-list',
    test: /^[ \t]*(?:[-*+]|\d+[.)])[ \t]+\[[ xX]\]/m,
    message: 'Markdown task checkboxes belong in Plans or Tasks, not Docs.',
  },
  {
    code: 'work-heading',
    test: new RegExp(
      `^${HEADING}(?:todo|todos|phase\\s+[0-9ivx]+|acceptance\\s+criteria)${HEADING_END}$`,
      'im'
    ),
    message:
      'Plan-structure headings (Todo, Phase N, Acceptance criteria) belong in Plans, not Docs.',
  },
  {
    code: 'report-heading',
    test: new RegExp(
      `^${HEADING}(?:changed\\s+files|tests\\s+run|remaining\\s+(?:work|issues))${HEADING_END}$`,
      'im'
    ),
    message:
      'Report-structure headings (Changed files, Tests run, Remaining work) belong in execution Reports, not Docs.',
  },
]

/**
 * Delivery-narration signals. Matches warn in every mode; they stay
 * warnings because changelogs, migration guides, troubleshooting and
 * historical notes use them legitimately.
 */
const SOFT_PATTERNS: Array<Pattern & { code: SoftPatternCode }> = [
  {
    code: 'delivery-deixis',
    test: /\b(?:this pr|in this change|this change)\b/i,
    message:
      'Delivery deixis ("this PR", "this change") dates the prose; describe the software as it stands.',
  },
  {
    code: 'first-person',
    test: /\b(?:we|i)\s+(?:[a-z]+ly\s+)?(?:added|updated|changed|fixed|implemented|created|removed|moved|renamed|refactored|shipped|landed)\b/i,
    message:
      'First-person change narration reads as a report; prefer impersonal durable phrasing.',
  },
  {
    code: 'change-narration',
    test: /\b(?:was|were|has been|have been)\s+(?:added|removed|changed|updated|moved|renamed|refactored)\b/i,
    message:
      'Change narration ("was added") describes history; describe current behavior instead.',
  },
  {
    code: 'issue-ref',
    test: /(?:#\d+|\b[A-Z]{2,}-[A-Za-z0-9-]*\d+\b)/,
    message:
      'Issue/PR identifiers in prose go stale; link durable concepts instead.',
  },
  {
    code: 'time-relative',
    test: /\b(?:currently|recently|lately|follow-up)\b/i,
    message:
      'Time-relative words ("currently", "recently") decay; state what is true without them.',
  },
  {
    code: 'new-content',
    test: /\bnew\b/i,
    message:
      '“New” dates prose outside changelog and migration sections; describe the current state.',
  },
]

export type SectionContract = {
  /** Durable content this section must carry. */
  required: string
  /** Pattern codes enforced against this section's text. */
  forbidden: PatternCode[]
  minChars: number
  maxChars: number
  /** One-line shape agents should follow. */
  skeleton: string
}

const ALL: PatternCode[] = [
  ...HARD_PATTERNS.map((p) => p.code),
  ...SOFT_PATTERNS.map((p) => p.code),
]

function contract(
  required: string,
  skeleton: string,
  minChars = 40,
  maxChars = 12000
): SectionContract {
  return { required, forbidden: [...ALL], minChars, maxChars, skeleton }
}

/**
 * Minimum content contract per profile section key. Custom keys (the Live
 * baseline uses bespoke keys) fall back to DEFAULT_SECTION_CONTRACT.
 */
export const SECTION_CONTENT_CONTRACTS = {
  authentication: contract(
    'How callers authenticate and which scopes are required.',
    'Credential mechanism and scopes; never credential values.'
  ),
  pagination: contract(
    'How clients traverse result sets.',
    'Cursor or page parameters, limits and continuation behavior.'
  ),
  'rate-limits': contract(
    'Documented request limits and backoff behavior.',
    'Limits, response metadata and retry policy supported by evidence.'
  ),
  idempotency: contract(
    'How repeated requests are handled.',
    'Idempotency key scope, retention and replay semantics.'
  ),
  webhooks: contract(
    'Event delivery contracts and verification.',
    'Events, signature verification, retries and deduplication.'
  ),
  'error-handling': contract(
    'How API clients interpret and recover from failures.',
    'Error envelope, stable codes and recovery links.'
  ),
  'common-workflows': contract(
    'Evidence-supported sequences of API operations.',
    'Prerequisites, ordered calls and observable outcome.'
  ),
  rules: contract(
    'Durable business rules and their precedence.',
    'Rules, priorities and exceptions.'
  ),
  calculation: contract(
    'Calculation inputs, units, rounding and formulas.',
    'Formula with units, rounding and worked result.'
  ),
  conditions: contract(
    'When the rule applies, including exclusions.',
    'Preconditions, exclusions and eligibility.'
  ),
  configuration: contract(
    'Settings that control behavior, with safe defaults.',
    'Setting name, type, default and effect; never secret values.'
  ),
  'edge-cases': contract(
    'Boundary behavior supported by implementation evidence.',
    'Boundary inputs, resulting behavior and recovery.'
  ),
  invariants: contract(
    'Conditions the software always preserves.',
    'Invariant and enforcement boundary.'
  ),
  inputs: contract(
    'Inputs to the business rule and their meanings.',
    'Input, type, units and valid range.'
  ),
  'related-concepts': contract(
    'Related concepts a reader can explore.',
    'Concept links and how they relate.'
  ),
  purpose: contract(
    'User-facing problem and durable behavior in scope.',
    'What it does, for whom, and what is out of scope.',
    40,
    6000
  ),
  actions: contract(
    'Principal product/system actions, not implementation tasks.',
    'Named actions with inputs, effects, and who may invoke them.',
    40,
    10000
  ),
  states: contract(
    'Durable product states and their transitions.',
    'State inventory with allowed transitions and triggers.',
    40,
    8000
  ),
  permissions: contract(
    'Access semantics: who can do what, and how it is enforced.',
    'Roles/capabilities table with enforcement points.',
    40,
    6000
  ),
  limitations: contract(
    'Real current boundaries and unsupported paths.',
    'Bulleted limits with workarounds where they exist.',
    40,
    6000
  ),
  empty: contract(
    'Empty-state behavior and how to leave it.',
    'What renders empty, why, and the path to content.',
    40,
    4000
  ),
  error: contract(
    'User-visible error presentation and recovery.',
    'Error cases with messages and recovery steps.',
    40,
    6000
  ),
  reference: contract(
    'Generated or curated source truth for the contract surface.',
    'Canonical signature/table rows with types and defaults.',
    40,
    24000
  ),
  examples: contract(
    'Valid request/response or SDK usage that runs today.',
    'Minimal working example, then one realistic variant.',
    40,
    24000
  ),
  errors: contract(
    'Stable error conditions and codes with causes.',
    'Error table: code, trigger, and resolution.',
    40,
    10000
  ),
  usage: contract(
    'Correct library usage from install to common calls.',
    'Install, quickstart, then common-call recipes.',
    40,
    16000
  ),
  meaning: contract(
    'What each field/entity means in domain terms.',
    'Field glossary with units, nullability, and invariants.',
    40,
    12000
  ),
  lifecycle: contract(
    'Record lifecycle from creation to deletion.',
    'Stages with transitions, retention, and terminal states.',
    40,
    8000
  ),
  responsibility: contract(
    'Service boundary and ownership.',
    'Owns / does not own, with on-call and upstream owners.',
    40,
    6000
  ),
  dependencies: contract(
    'Dependent systems and contracts with failure impact.',
    'Dependency table with direction and degradation behavior.',
    40,
    8000
  ),
  'failure-modes': contract(
    'Observable failures with detection and impact.',
    'Failure table: signal, blast radius, detection.',
    40,
    10000
  ),
  operations: contract(
    'How to operate and recover the service.',
    'Run procedures: deploy, scale, restart, recover.',
    40,
    16000
  ),
  objective: contract(
    'Workflow goal and success criteria.',
    'Goal, inputs, outputs, and done criteria.',
    40,
    6000
  ),
  failure: contract(
    'How this workflow fails and what partial state remains.',
    'Failure points with partial-state and retry semantics.',
    40,
    8000
  ),
  recovery: contract(
    'Recovery path back to a good state.',
    'Ordered recovery steps with verification checks.',
    40,
    10000
  ),
  'failure-handling': contract(
    'Automatic retries, dead-lettering, and alerting.',
    'Retry policy, poison handling, and alert routing.',
    40,
    8000
  ),
  runbook: contract(
    'Incident response steps in execution order.',
    'Triage, mitigate, resolve, verify — numbered.',
    40,
    16000
  ),
  sequencing: contract(
    'Call ordering, preconditions, and concurrency rules.',
    'Sequence diagram or ordered rules with violations.',
    40,
    8000
  ),
  intent: contract(
    'Why each option exists and when to change it.',
    'Option rationale with defaults and change guidance.',
    40,
    8000
  ),
  overview: contract(
    'Durable summary a newcomer can act on.',
    'What it is, why it matters, where to go next.',
    40,
    6000
  ),
} satisfies Record<string, SectionContract>

export const DEFAULT_SECTION_CONTRACT: SectionContract = contract(
  'Durable software truth a reader can act on without change context.',
  'Concept, behavior, then pointers to deeper material.',
  40,
  12000
)

/** One owner for impact requirements and the content accepted for each key. */
export const DOCS_PROFILE_MAP: Record<
  SoftwareProfile,
  {
    modes: string[]
    audiences: string[]
    sectionKeys: Array<keyof typeof SECTION_CONTENT_CONTRACTS>
  }
> = {
  'business-rule': {
    modes: ['explanation', 'how-to'],
    audiences: ['user', 'administrator', 'developer'],
    sectionKeys: [
      'purpose',
      'conditions',
      'inputs',
      'rules',
      'calculation',
      'configuration',
      'examples',
      'edge-cases',
      'permissions',
      'related-concepts',
    ],
  },
  'product-feature': {
    modes: ['overview', 'how-to'],
    audiences: ['user', 'administrator', 'developer'],
    sectionKeys: ['purpose', 'actions', 'states', 'permissions', 'limitations'],
  },
  'ui-surface': {
    modes: ['how-to', 'explanation'],
    audiences: ['user', 'developer'],
    sectionKeys: ['purpose', 'actions', 'empty', 'error', 'permissions'],
  },
  'http-api': {
    modes: ['reference', 'how-to'],
    audiences: ['developer'],
    sectionKeys: ['reference', 'examples', 'errors'],
  },
  'sdk-library': {
    modes: ['reference', 'how-to'],
    audiences: ['developer'],
    sectionKeys: ['reference', 'usage', 'examples'],
  },
  cli: {
    modes: ['reference', 'how-to'],
    audiences: ['developer', 'operator'],
    sectionKeys: ['reference', 'examples'],
  },
  'data-model': {
    modes: ['reference', 'explanation'],
    audiences: ['developer'],
    sectionKeys: ['reference', 'meaning', 'lifecycle'],
  },
  'service-runtime': {
    modes: ['architecture', 'runbook'],
    audiences: ['operator', 'developer'],
    sectionKeys: [
      'responsibility',
      'dependencies',
      'failure-modes',
      'operations',
    ],
  },
  workflow: {
    modes: ['explanation', 'how-to'],
    audiences: ['developer', 'operator'],
    sectionKeys: ['objective', 'failure', 'recovery'],
  },
  'worker-job': {
    modes: ['runbook', 'reference'],
    audiences: ['operator', 'developer'],
    sectionKeys: ['responsibility', 'failure-handling', 'runbook'],
  },
  'tool-contract': {
    modes: ['reference', 'how-to'],
    audiences: ['developer'],
    sectionKeys: ['reference', 'examples', 'sequencing'],
  },
  config: {
    modes: ['reference', 'explanation'],
    audiences: ['operator', 'developer'],
    sectionKeys: ['reference', 'intent', 'examples'],
  },
  generic: {
    modes: ['overview'],
    audiences: ['developer'],
    sectionKeys: ['overview'],
  },
}

export function contractForSectionKey(key: string): SectionContract {
  return Object.hasOwn(SECTION_CONTENT_CONTRACTS, key)
    ? SECTION_CONTENT_CONTRACTS[key as keyof typeof SECTION_CONTENT_CONTRACTS]
    : DEFAULT_SECTION_CONTRACT
}

export type LintFinding = {
  key: string
  code: PatternCode | 'empty-section' | 'thin-section' | 'oversize-section'
  message: string
}

export type LintPatchSection = {
  key: string
  title: string
  bodyMarkdown: string | null
}

export type LintResult = {
  errors: LintFinding[]
  warnings: LintFinding[]
}

/** Fenced examples describe syntax, including task payloads, rather than work. */
function proseOutsideFences(markdown: string): string {
  let fence: { character: string; length: number } | null = null
  return markdown
    .split('\n')
    .map((line) => {
      const marker = line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/)
      if (!fence) {
        if (!marker) return line
        fence = { character: marker[1]![0]!, length: marker[1]!.length }
      } else if (
        marker &&
        marker[1]![0] === fence.character &&
        marker[1]!.length >= fence.length &&
        marker[2]!.trim() === ''
      )
        fence = null
      return ''
    })
    .join('\n')
}

/**
 * Deterministic lint over patch sections. Pure: no database reads, so
 * The patch engine runs it before any write. Titles are checked with heading
 * patterns since a section title is itself a heading.
 */
export function lintPatchSections(sections: LintPatchSection[]): LintResult {
  const errors: LintFinding[] = []
  const warnings: LintFinding[] = []
  for (const section of sections) {
    const text = `${section.title}\n${proseOutsideFences(section.bodyMarkdown ?? '')}`
    const contract = contractForSectionKey(section.key)
    // A changelog, migration guide, or release note legitimately explains
    // what changed; it is not an implementation report. Delivery-report
    // headings and the word "new" stay legitimate there, while plan
    // structures (task lists, phase/acceptance headings) still reject.
    const historical =
      /\b(?:changelog|change log|migration|release[- ]notes)\b/i.test(
        `${section.key} ${section.title}`
      )
    if (section.bodyMarkdown !== null && section.bodyMarkdown.trim() === '') {
      errors.push({
        key: section.key,
        code: 'empty-section',
        message:
          'Section body is empty; remove the section instead of blanking it.',
      })
      continue
    }
    for (const pattern of HARD_PATTERNS) {
      if (!contract.forbidden.includes(pattern.code)) continue
      if (pattern.code === 'report-heading' && historical) continue
      if (pattern.test.test(text)) {
        errors.push({
          key: section.key,
          code: pattern.code,
          message: pattern.message,
        })
      }
    }
    for (const pattern of SOFT_PATTERNS) {
      if (!contract.forbidden.includes(pattern.code)) continue
      if (pattern.code === 'new-content' && historical) continue
      if (pattern.test.test(text)) {
        warnings.push({
          key: section.key,
          code: pattern.code,
          message: pattern.message,
        })
      }
    }
    if (section.bodyMarkdown !== null) {
      const length = section.bodyMarkdown.trim().length
      if (length < contract.minChars) {
        warnings.push({
          key: section.key,
          code: 'thin-section',
          message: `Section is ${length} chars, below the ${contract.minChars}-char floor for '${section.key}'; expand or merge it.`,
        })
      } else if (length > contract.maxChars) {
        warnings.push({
          key: section.key,
          code: 'oversize-section',
          message: `Section is ${length} chars, above the ${contract.maxChars}-char ceiling for '${section.key}'; split it.`,
        })
      }
    }
  }
  return { errors, warnings }
}

const CHANGE_NOTE_REGEXES = DOCS_CHANGE_NOTE_PHRASES.map((phrase) => {
  const escaped = phrase
    .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    .replace(/\s+/g, '\\s+')
  const prefix = /^\w/.test(phrase) ? '\\b' : ''
  const suffix = /\w$/.test(phrase) ? '\\b' : ''
  return { phrase, regex: new RegExp(`${prefix}${escaped}${suffix}`, 'i') }
})

export function findDocsChangeNotePhrases(text: string): string[] {
  const matched: string[] = []
  for (const { phrase, regex } of CHANGE_NOTE_REGEXES) {
    if (
      phrase === 'this change' &&
      matched.includes('unchanged by this change')
    )
      continue
    if (regex.test(text)) matched.push(phrase)
  }
  return matched
}

function countMarkdownSteps(markdown: string): number {
  const text = proseOutsideFences(markdown)
  const listItems =
    text.match(/^[ \t]*(?:[-*+]|\d+[.)])[ \t]+\S/gm)?.length ?? 0
  if (listItems > 0) return listItems
  const stepHeadings =
    text.match(/^[ \t]*(?:#{1,6}[ \t]+\S|(?:\*\*)?step[ \t]+\d+\b)/gim)
      ?.length ?? 0
  return stepHeadings
}

function hasQuickstartResultText(markdown: string): boolean {
  const text = proseOutsideFences(markdown).trim()
  if (!text || isDocsPlaceholder(text)) return false
  return /\b(?:result|expected|output|verify|see|starts|listening|returns|prints|opens|ready|works)\b/i.test(
    text
  )
}

export type UnitWarningInput = {
  kind?: string | null
  fields?: Record<string, unknown>
  sections: ReadonlyArray<{
    key?: string
    heading?: string
    title?: string
    markdown?: string | null
    bodyMarkdown?: string | null
  }>
}

/**
 * Deterministic D34 section warnings for unit writes and readiness checks.
 * Never blocks publication; surfaces placeholders, change-note phrasing, and
 * thin quickstarts.
 */
export function lintUnitWarnings(input: UnitWarningInput): DocsUnitWarning[] {
  const warnings: DocsUnitWarning[] = []
  const authored = input.sections.filter(
    (s) =>
      s.key !== 'fields' && (s.heading ?? s.title ?? '') !== 'Structured fields'
  )

  for (const section of authored) {
    const title = (section.heading ?? section.title ?? '').trim() || 'Section'
    const body = section.markdown ?? section.bodyMarkdown ?? ''

    if (isDocsPlaceholder(body)) {
      warnings.push({ section: title, kind: 'placeholder' })
    }

    const prose = `${title}\n${proseOutsideFences(body)}`
    for (const phrase of findDocsChangeNotePhrases(prose)) {
      warnings.push({ section: title, kind: 'change-note', phrase })
    }

    if (
      input.kind !== 'quickstart' &&
      /^quickstart$/i.test(title) &&
      !isDocsPlaceholder(body) &&
      !/^\s*quickstart:[a-z0-9._/-]+\s*$/i.test(body)
    ) {
      const steps = countMarkdownSteps(body)
      if (steps < 2 || !hasQuickstartResultText(body)) {
        warnings.push({ section: title, kind: 'thin-quickstart' })
      }
    }
  }

  if (input.kind === 'quickstart') {
    const fields = input.fields ?? {}
    const stepsSection = authored.find((s) =>
      /^(?:steps|quickstart)$/i.test((s.heading ?? s.title ?? '').trim())
    )
    const resultSection = authored.find((s) =>
      /^(?:result|expected result|output|verify|what you see|check it works)$/i.test(
        (s.heading ?? s.title ?? '').trim()
      )
    )
    const stepsMarkdown =
      stepsSection !== undefined
        ? (stepsSection.markdown ?? stepsSection.bodyMarkdown ?? '')
        : authored.map((s) => s.markdown ?? s.bodyMarkdown ?? '').join('\n')

    const hasExplicitStepsArray = Array.isArray(fields.steps)
    const fieldStepCount = hasExplicitStepsArray
      ? (fields.steps as unknown[]).filter(
          (item) =>
            item !== null &&
            item !== undefined &&
            (typeof item !== 'string' ||
              (item.trim() !== '' && !isDocsPlaceholder(item)))
        ).length
      : 0
    const markdownStepCount = countMarkdownSteps(stepsMarkdown)
    const stepCount = hasExplicitStepsArray
      ? fieldStepCount
      : markdownStepCount

    const fieldResult =
      typeof fields.result === 'string' ? fields.result.trim() : ''
    const hasFieldResult =
      fieldResult !== '' &&
      !isDocsPlaceholder(fieldResult) &&
      !/^(?:unknown|n\/?a|tbd|todo)\.?$/i.test(fieldResult)
    const resultMarkdown =
      resultSection?.markdown ?? resultSection?.bodyMarkdown ?? ''
    const hasSectionResult =
      resultMarkdown.trim() !== '' && !isDocsPlaceholder(resultMarkdown)
    const hasExpectedResult =
      fields.result !== undefined
        ? hasFieldResult
        : hasSectionResult || hasQuickstartResultText(stepsMarkdown)

    if (stepCount < 2 || !hasExpectedResult) {
      warnings.push({ section: 'Quickstart', kind: 'thin-quickstart' })
    }
  }

  return warnings
}

