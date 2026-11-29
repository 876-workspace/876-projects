import {
  extractMarkdocLintSignals,
  validateMarkdoc,
  type MarkdocLintSignals,
  type MarkdocValidationError,
} from '@876/projects/docs-markdoc'
import {
  DOCS_CHANGE_NOTE_PHRASES,
  DOCS_TEMPLATES,
  DOCS_UNIT_KINDS,
  isDocsPlaceholder,
  missingDocsFields,
  type DocsDepth,
  type DocsTemplate,
  type DocsUnitCheckId,
  type DocsUnitFinding,
  type DocsUnitKind,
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
  const stepTags = extractMarkdocLintSignals(markdown).stepTagCount
  if (stepTags > 0) return stepTags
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

type LintSection = {
  key?: string
  heading?: string
  title?: string
  markdown?: string | null
  bodyMarkdown?: string | null
}

/** What `lintDocsUnit` reads: a the `docs.write` workflow unit, or a stored page in readiness. */
export type DocsUnitLintInput = {
  unitKey?: string
  kind?: string | null
  title?: string
  summary?: string
  fields?: Record<string, unknown>
  sections: ReadonlyArray<LintSection>
}

/** Returned once a unit is refused for the second time in one Execution (D09). */
export const DOCS_UNIT_ESCALATION_LINE =
  'This page failed the documentation checks twice. Fix what you can, keep the page as written, and ask your orchestrator to review it in your report.'

/** Error code returned by `docs.write` when Markdoc validation fails (D03, spec §4). */
export const DOCS_INVALID_MARKDOC_CODE = 'docs/invalid-markdoc' as const

export type DocsUnitMarkdocError = MarkdocValidationError & {
  section: string
}

/**
 * Validates Markdoc across every authored section of a `docs.write` unit using
 * `@876/projects/docs-markdoc`'s allowlisted Markdoc schema and returns teaching errors.
 */
export function validateDocsUnitMarkdoc(
  input: Pick<DocsUnitLintInput, 'sections'>
): DocsUnitMarkdocError[] {
  const errors: DocsUnitMarkdocError[] = []
  for (const section of input.sections) {
    if (section.key === 'fields') continue
    const body = sectionBody(section)
    if (!body) continue
    const heading = sectionHeading(section)
    const result = validateMarkdoc(body)
    for (const err of result.errors) {
      errors.push({ ...err, section: heading })
    }
  }
  return errors
}

export function formatMarkdocRefusalMessage(
  errors: ReadonlyArray<DocsUnitMarkdocError>
): string {
  const count = errors.length
  const header =
    count === 1
      ? 'Invalid Markdoc content (1 error):'
      : `Invalid Markdoc content (${count} errors):`
  const lines = errors.map((err) => `- [${err.section}] ${err.message}`)
  return [header, ...lines].join('\n')
}

/** Kinds written for maintainers, whose titles and prose name code (D07). */
const MAINTAINER_KINDS = new Set<string>(['module', 'symbol', 'runbook'])

/** Kinds belonging to Internals or Operations layers where DW-08 permits code references (spec §4.1). */
const INTERNALS_OR_OPERATIONS_KINDS = new Set<string>([
  'module',
  'symbol',
  'architecture',
  'decision',
  'runbook',
  'job',
  'config',
  'metric',
  'analytics-report',
])

const SECRET_PLACEHOLDER = /^<[A-Z][A-Z0-9_]*>$/

function isInternalsOrOperationsPage(
  kind: DocsUnitKind | null,
  fields: Record<string, unknown>
): boolean {
  if (!kind) return false
  if (INTERNALS_OR_OPERATIONS_KINDS.has(kind)) return true
  if (kind === 'endpoint' && fields.audience === 'internal') return true
  return false
}

/** Headings every kind may add for its `detail` and `maintainer` fields (D05). */
const DETAIL_HEADINGS = [
  "how it's built",
  'how it is built',
  'maintainer details',
]

const PLACEHOLDER_TEXT =
  /^(?:tbd|todo|n\/?a|coming soon|to be documented|\.{3,})\.?$/i

const HTTP_METHOD = /\b(?:GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\b/
const URL_PATH = /(?:^|[\s("'])(\/[\w{}:.-]+(?:\/[\w{}:.-]*)*)/
const DOTTED_PRODUCT_NAMES = new Set([
  'next.js',
  'node.js',
  'vue.js',
  'react.js',
  'three.js',
  'd3.js',
  'chart.js',
  'express.js',
  'nuxt.js',
  'svelte.js',
  'preact.js',
  'alpine.js',
  'nest.js',
  'ember.js',
  'solid.js',
])
const RELATIVE_PREFIX_PATH =
  /(?:^|[\s("'`])(\.{1,2}\/[\w.@-]+(?:\/[\w.@-]*)*)/
const WINDOWS_PATH = /(?:^|[\s("'`])([A-Za-z0-9._-]+\\[\w.\\@-]+)/
const REPO_ROOT_PATH =
  /(?:^|[\s("'`])((?:apps|packages|src|lib|mcp|sdk|cli|features|modules|components|routes|services|pages|app|api|db|prisma|scripts|config|server|client|internal|cmd|web|public|tests?|__tests__)\/[\w.@-]+(?:\/[\w.@-]*)*)/
const MULTI_SEGMENT_PATH = /(?:^|[\s("'`])([\w.@-]+(?:\/[\w.@-]+){2,})/
const CODE_FILE_NAME =
  /(?:^|[\s("'`])([\w./@-]+\.(?:tsx?|jsx?|mjs|cjs|mts|cts|py|go|rb|rs|java|kt|swift|sql|prisma|ya?ml|json|toml|ini|env|sh|bash|zsh|css|scss|less|html|md|mdx|xml|graphql|gql|proto))(?=$|[\s)"'`,.:;!?])/gi
const WHOLE_LOWER_PATH = /^\.?[a-z0-9][a-z0-9._-]*\/[a-z0-9][a-z0-9._-]*$/

function filePathInTitle(text: string): string | null {
  const trimmed = text.trim()
  const prefixed = trimmed.match(RELATIVE_PREFIX_PATH)?.[1]
  if (prefixed) return prefixed
  const win = trimmed.match(WINDOWS_PATH)?.[1]
  if (win) return win
  const root = trimmed.match(REPO_ROOT_PATH)?.[1]
  if (root) return root
  const multi = trimmed.match(MULTI_SEGMENT_PATH)?.[1]
  if (multi) return multi
  for (const match of trimmed.matchAll(CODE_FILE_NAME)) {
    const candidate = match[1]
    if (candidate && !DOTTED_PRODUCT_NAMES.has(candidate.toLowerCase())) {
      return candidate
    }
  }
  if (WHOLE_LOWER_PATH.test(trimmed)) return trimmed
  return null
}

const BANNED_TITLE_WORDS =
  /\b(?:endpoints?|routes?|routers?|controllers?|handlers?|services?|evaluators?|BFF|modules?|helpers?)\b/i

/** Capitalized words a reader knows, allowed in titles (D06 bans other all-caps words). */
const TITLE_ACRONYMS = new Set([
  'AI',
  'API',
  'CLI',
  'CSV',
  'DNS',
  'EU',
  'FAQ',
  'GCT',
  'HTML',
  'HTTPS',
  'IBAN',
  'ID',
  'IP',
  'JMD',
  'JSON',
  'MCP',
  'MFA',
  'OIDC',
  'OTP',
  'PDF',
  'PIN',
  'QR',
  'SAML',
  'SDK',
  'SMS',
  'SSO',
  'TLS',
  'TRN',
  'UI',
  'UK',
  'URL',
  'US',
  'USD',
  'VAT',
])

/** First words of Stripe-style operation labels ("Create an invoice"). */
const OPERATION_VERBS = new Set(
  (
    'accept add apply approve archive assign attach calculate cancel capture check claim close complete confirm ' +
    'connect count create decline delete detach disable disconnect download duplicate enable end estimate export ' +
    'finalize generate grant import invite issue link list lock mark merge move open pause pay preview publish ' +
    'record refresh refund register reject release remove rename reorder replay report request reset resolve ' +
    'restore resume retrieve retry return revoke rotate run schedule search send set start stop submit subscribe ' +
    'sync test unlink unlock unsubscribe update upload validate verify void'
  ).split(' ')
)

/** Title rules and examples, quoted from guidance §1 "Titles and menu labels" (D06). */
const TITLE_RULE = {
  guide: 'Guides start with a verb, in sentence case.',
  explains:
    'A page that explains how something behaves is "How <things> work" or a plain noun.',
  object: 'An API or SDK object is "The <Name> object".',
  operation: 'An API operation is "<Verb> a/an <noun>".',
  method: 'An SDK method is "<Verb> <what>".',
  never:
    'Never put these in a title: an HTTP method (GET, POST), a path (/v1/…), a file or folder name, a code identifier, a word in capitals, or the words endpoint, route, router, controller, handler, service, evaluator, BFF, module or helper.',
  length: 'Keep titles under 65 characters.',
} as const

type TitleShape = {
  rule: string
  example: string
  fits: (title: string) => boolean
}

const startsLikeGuide = (title: string) =>
  !/^(?:A|An|The|How)\b/.test(title) && !/^[A-Za-z]{3,}ing\b/.test(title)

const GUIDE: TitleShape = {
  rule: TITLE_RULE.guide,
  example: 'Send invoice reminders',
  fits: startsLikeGuide,
}
const EXPLAINS: TitleShape = {
  rule: TITLE_RULE.explains,
  example: 'How invoice reminders work',
  fits: (title) => !/^How to\b/i.test(title),
}
const TITLE_SHAPES: Partial<Record<DocsUnitKind, TitleShape>> = {
  'how-to': GUIDE,
  quickstart: { ...GUIDE, example: 'Create and send your first invoice' },
  concept: EXPLAINS,
  workflow: EXPLAINS,
  'business-rule': EXPLAINS,
  'data-model': {
    rule: TITLE_RULE.object,
    example: 'The Invoice object',
    fits: (title) => /^The .+ object$/.test(title),
  },
  endpoint: {
    rule: TITLE_RULE.operation,
    example: 'Create an invoice',
    fits: (title) => OPERATION_VERBS.has(title.split(/\s+/)[0]!.toLowerCase()),
  },
  'sdk-method': {
    rule: TITLE_RULE.method,
    example: 'Create a client',
    fits: startsLikeGuide,
  },
}
const DEFAULT_TITLE_EXAMPLE = 'How execution rules work'

/** File paths, file names, symbols and schema code in reader text (DW-08). */
const CODE_REFERENCES: RegExp[] = [
  /(?<![\w/])(?:apps|packages|src|mcp|sdk|cli)(?:\/[\w.@-]*[\w@-])+/,
  /\b[\w-]+(?:\.[\w-]+)*\.(?:tsx?|jsx?|mjs|cjs|py|go|rb|rs|java|sql|prisma|ya?ml)\b/,
  /(?<=\w)#[A-Za-z_]\w*(?:\(\))?/,
  /\bline \d+\b/i,
  /\bz\.[a-z]+\(/,
  /\b[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)+\([^)\n]*\)|\b[a-z][a-z0-9]*[A-Z][\w$]*\([^)\n]*\)|\b[A-Za-z_$][\w$]*\(\)/,
  /[=!]==|=>|&&/,
]
const KNOWN_DOTTED_NAMES =
  /^(?:next|node|nuxt|vue|deno|bun|three|express|chart|d3)\.js$/i

/** Fields that hold code or values by design; DW-08 never reads them. */
const CODE_VALUED_KEYS = new Set([
  'args',
  'code',
  'default',
  'enforcedAt',
  'env',
  'example',
  'examples',
  'flags',
  'import',
  'key',
  'method',
  'name',
  'package',
  'path',
  'payload',
  'requestBody',
  'responses',
  'route',
  'signature',
  'sources',
  'thrownBy',
  'type',
  'usage',
  'value',
])

const SECRET_PATTERNS: RegExp[] = [
  /\b(?:sk|rk|pk)_live_[A-Za-z0-9]*/,
  /\bghp_[A-Za-z0-9]{20,}/,
  /\bAKIA[0-9A-Z]{16}\b/,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /\bBearer\s+(?!<|YOUR_|EXAMPLE)[A-Za-z0-9._-]{20,}/i,
]

/** Acronym-number names that are not ticket references (DW-05). */
const NOT_TICKETS =
  /^(?:UTF|SHA|ISO|RFC|HTTP|TLS|AES|RSA|MD|ES|HS|RS|PS|IPV|ECMA|COVID)-/i

const STRUCTURED_LIST_FIELDS = [
  'params',
  'parameters',
  'object',
  'props',
  'fields',
  'inputs',
  'keys',
  'columns',
  'filters',
  'args',
  'flags',
]

function clip(text: string, max = 80): string {
  const flat = text.replace(/\s+/g, ' ').trim()
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat
}

function normalizeHeading(heading: string): string {
  return heading.trim().toLowerCase().replace(/[’`]/g, "'")
}

function normalizeProse(text: string): string {
  return text
    .toLowerCase()
    .replace(/[`*_>#|[\]().,;:!?'"’-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Prose outside fences, without inline code spans and link targets. */
function readerProse(markdown: string, keepInlineCode = true): string {
  const prose = proseOutsideFences(markdown).replace(/\]\([^)\n]*\)/g, ']')
  return keepInlineCode ? prose : prose.replace(/`[^`\n]*`/g, '')
}

function sentencesOf(text: string): string[] {
  return text
    .split('\n')
    .filter((line) => !/^\s*(?:\||#)/.test(line))
    .join(' ')
    .split(/[.!?]+(?:\s|$)/)
    .map((sentence) => sentence.trim())
    .filter((sentence) => /\w/.test(sentence))
}

function wordsIn(text: string): number {
  return text.split(/\s+/).filter((word) => /\w/.test(word)).length
}

function firstMatch(patterns: RegExp[], text: string): string | null {
  for (const pattern of patterns) {
    const found = text.match(pattern)
    if (!found) continue
    if (KNOWN_DOTTED_NAMES.test(found[0])) continue
    return found[0]
  }
  return null
}

/** Every string inside a field value, with the key it sits under. */
function stringsIn(
  value: unknown,
  key: string,
  out: Array<{ key: string; text: string }> = []
): Array<{ key: string; text: string }> {
  if (typeof value === 'string') out.push({ key, text: value })
  else if (Array.isArray(value))
    for (const item of value) stringsIn(item, key, out)
  else if (value && typeof value === 'object')
    for (const [child, item] of Object.entries(value))
      stringsIn(item, child, out)
  return out
}

function sectionHeading(section: LintSection): string {
  return (section.heading ?? section.title ?? '').trim() || 'Section'
}

function sectionBody(section: LintSection): string {
  return section.markdown ?? section.bodyMarkdown ?? ''
}

/** Headings whose fields are all `detail` or `maintainer` (D05): no reader prose checks. */
function nonReaderHeadings(template: DocsTemplate | undefined): Set<string> {
  const headings = new Set([...DETAIL_HEADINGS, 'open questions'])
  if (!template) return headings
  const hasReader = new Map<string, boolean>()
  for (const field of template.fields) {
    const heading = normalizeHeading(field.section)
    hasReader.set(
      heading,
      (hasReader.get(heading) ?? false) || field.tier === 'reader'
    )
  }
  for (const [heading, reader] of hasReader) if (!reader) headings.add(heading)
  return headings
}

function isKnownKind(kind: string | null | undefined): kind is DocsUnitKind {
  return !!kind && (DOCS_UNIT_KINDS as readonly string[]).includes(kind)
}

/**
 * The write-time checks (D09): DW-01..DW-14 for one unit, each finding with
 * its section, the matched text, a message and a fix hint. Pure; it runs on
 * every the `docs.write` workflow unit and on stored pages in readiness. Errors (DW-01,
 * DW-02, DW-06e, DW-08 in title, summary, purpose or rule, DW-11) refuse the
 * unit; everything else is a warning. Fenced code is never read as prose.
 */
export function lintDocsUnit(
  input: DocsUnitLintInput,
  template: DocsTemplate | undefined,
  depth: DocsDepth
): DocsUnitFinding[] {
  const unitKey = input.unitKey ?? ''
  const kind = isKnownKind(input.kind) ? input.kind : null
  const fields = input.fields ?? {}
  const findings: DocsUnitFinding[] = []
  const add = (
    ruleId: DocsUnitCheckId,
    severity: DocsUnitFinding['severity'],
    section: string,
    match: string,
    message: string,
    fixHint: string
  ) =>
    findings.push({
      unitKey,
      ruleId,
      section,
      severity,
      match: clip(match),
      message,
      fixHint,
    })
  const sections = input.sections
    .filter((section) => section.key !== 'fields')
    .map((section) => ({
      heading: sectionHeading(section),
      body: sectionBody(section),
    }))
  const keepInlineCodeForDw08 = kind !== 'cli-command' && kind !== 'quickstart'
  const sectionSignals = new Map<string, MarkdocLintSignals>()
  const signalsFor = (body: string): MarkdocLintSignals => {
    const cached = sectionSignals.get(body)
    if (cached) return cached
    const computed = extractMarkdocLintSignals(body, {
      keepInlineCode: keepInlineCodeForDw08,
    })
    sectionSignals.set(body, computed)
    return computed
  }
  const hidden = nonReaderHeadings(template)
  const readerSections = sections.filter(
    (section) => !hidden.has(normalizeHeading(section.heading))
  )
  const fieldTier = new Map(
    (template?.fields ?? []).map((field) => [field.name, field.tier])
  )
  const titleExample =
    (kind && TITLE_SHAPES[kind]?.example) ?? DEFAULT_TITLE_EXAMPLE

  // DW-01: work artifacts. The same patterns and changelog exemption as the
  // patch lint, so a unit that passes here never fails the batch later.
  for (const { heading, body } of sections) {
    const text = `${heading}\n${proseOutsideFences(body)}`
    const historical =
      /\b(?:changelog|change log|migration|release[- ]notes)\b/i.test(heading)
    for (const pattern of HARD_PATTERNS) {
      if (pattern.code === 'report-heading' && historical) continue
      const found = text.match(pattern.test)
      if (found)
        add(
          'DW-01',
          'error',
          heading,
          found[0],
          `Rejecting write: work-artifact structure "${clip(found[0])}" belongs in a Plan or execution Report, not Docs. Remove the checklist/heading and describe current software behavior.`,
          `Delete "${clip(found[0])}" and describe what the software does now.`
        )
    }
  }

  // DW-02: credentials, anywhere, fenced code, {% code %}, and Markdoc tag attributes included.
  const secretTexts = [
    { section: 'title', text: input.title ?? '' },
    { section: 'summary', text: input.summary ?? '' },
    ...Object.entries(fields).flatMap(([name, value]) =>
      stringsIn(value, name).map(({ text }) => ({ section: name, text }))
    ),
    ...sections.map(({ heading, body }) => ({ section: heading, text: body })),
  ]
  const dw02FlaggedSections = new Set<string>()
  for (const { section, text } of secretTexts) {
    const found = firstMatch(SECRET_PATTERNS, text)
    if (!found) continue
    const prefix = found.slice(0, 8)
    dw02FlaggedSections.add(section)
    add(
      'DW-02',
      'error',
      section,
      `${prefix}…`,
      `This looks like a secret ("${prefix}…"). Replace it with a placeholder such as <YOUR_API_KEY>. Never write real credentials in documentation.`,
      `Replace "${prefix}…" with <YOUR_API_KEY>.`
    )
  }
  // Also inspect parsed Markdoc tag attributes (catches escaped attribute secrets
  // and non-placeholder defaults on `{% attribute secret=true %}`).
  for (const { heading, body } of sections) {
    if (!body) continue
    const signals = signalsFor(body)
    for (const signal of signals.secretAttributeValues) {
      if (signal.isSecretAttrDefault) {
        if (
          SECRET_PLACEHOLDER.test(signal.value) ||
          isDocsPlaceholder(signal.value)
        ) {
          continue
        }
        if (dw02FlaggedSections.has(heading)) continue
        dw02FlaggedSections.add(heading)
        const prefix = signal.value.slice(0, 4)
        add(
          'DW-02',
          'error',
          heading,
          `${prefix}…`,
          `This looks like a secret ("${prefix}…"). Replace it with a placeholder such as <SECRET_VALUE>. Never write real credentials in documentation.`,
          'Keep the attribute name and type, and replace the secret default with <SECRET_VALUE> or omit default.'
        )
        continue
      }
      if (dw02FlaggedSections.has(heading)) continue
      const found = firstMatch(SECRET_PATTERNS, signal.value)
      if (!found) continue
      dw02FlaggedSections.add(heading)
      const prefix = found.slice(0, 8)
      add(
        'DW-02',
        'error',
        heading,
        `${prefix}…`,
        `This looks like a secret ("${prefix}…"). Replace it with a placeholder such as <YOUR_API_KEY>. Never write real credentials in documentation.`,
        `Replace "${prefix}…" with <YOUR_API_KEY>.`
      )
    }
  }
  if (Array.isArray(fields.keys))
    for (const entry of fields.keys) {
      if (!entry || typeof entry !== 'object') continue
      const setting = entry as Record<string, unknown>
      const value = [
        setting.value,
        setting.secret === true ? setting.default : undefined,
      ].find(
        (candidate) => typeof candidate === 'string' && candidate.trim() !== ''
      ) as string | undefined
      if (!value) continue
      const prefix = value.slice(0, 4)
      add(
        'DW-02',
        'error',
        'keys',
        `${prefix}…`,
        `This looks like a secret ("${prefix}…"). Replace it with a placeholder such as <YOUR_API_KEY>. Never write real credentials in documentation.`,
        'Keep the setting name and type, and leave its value out.'
      )
    }

  // DW-03: fields required at this depth (PD-D07).
  const missing = kind ? missingDocsFields(kind, fields, depth) : []
  if (missing.length)
    add(
      'DW-03',
      'warning',
      'fields',
      missing.join(', '),
      `Missing or invalid fields for depth "${depth}": ${missing.join(', ')}. Provide concrete values from code; for a list with zero items pass [].`,
      `Add ${missing.map((name) => `"${name}"`).join(', ')} to fields. The requirement stays open until they are filled.`
    )

  // DW-04: placeholders.
  const placeholder = (text: string) => {
    const trimmed = text.trim()
    return isDocsPlaceholder(trimmed) || PLACEHOLDER_TEXT.test(trimmed)
  }
  const placeholderFinding = (section: string, match: string) =>
    add(
      'DW-04',
      'warning',
      section,
      match,
      `Placeholder text ("${clip(match) || 'empty'}") is not allowed. Write what the software does today, or omit optional empty sections so nothing empty renders.`,
      `Replace "${clip(match) || 'the empty text'}" with what the software does, or leave it out.`
    )
  if (input.summary !== undefined && placeholder(input.summary))
    placeholderFinding('summary', input.summary)
  for (const { heading, body } of sections)
    if (placeholder(proseOutsideFences(body)) && !/```|~~~/.test(body))
      placeholderFinding(heading, body)
  for (const [name, value] of Object.entries(fields))
    if (
      typeof value === 'string' &&
      value.trim() !== '' &&
      !missing.includes(name) &&
      placeholder(value)
    )
      placeholderFinding(name, value)

  // DW-05: change notes and ticket references (not on decision records).
  if (kind !== 'decision') {
    const changeTexts = [
      ...(input.summary ? [{ section: 'summary', text: input.summary }] : []),
      ...sections.map(({ heading, body }) => ({
        section: heading,
        text: `${heading}\n${proseOutsideFences(body)}`,
      })),
    ]
    for (const { section, text } of changeTexts) {
      const matches = new Set<string>(findDocsChangeNotePhrases(text))
      for (const pattern of SOFT_PATTERNS) {
        if (
          ![
            'delivery-deixis',
            'change-narration',
            'issue-ref',
            'time-relative',
          ].includes(pattern.code)
        )
          continue
        const found = text.match(pattern.test)
        if (!found) continue
        if (pattern.code === 'issue-ref' && NOT_TICKETS.test(found[0])) continue
        if (
          [...matches].some((phrase) =>
            phrase.toLowerCase().includes(found[0].toLowerCase())
          )
        )
          continue
        matches.add(found[0])
      }
      for (const match of matches)
        add(
          'DW-05',
          'warning',
          section,
          match,
          `Phrase "${clip(match)}" reads like a change note or ticket reference. Rewrite in present tense describing what the software does now (e.g., replace "was added" with "supports").`,
          `Rewrite the sentence with "${clip(match)}" to say what the software does now.`
        )
    }
  }

  // DW-06e and DW-06: titles and menu labels (D06).
  const titles = [
    ...(input.title !== undefined
      ? [{ section: 'title', text: input.title }]
      : []),
    ...(typeof fields.sidebarLabel === 'string'
      ? [{ section: 'sidebarLabel', text: fields.sidebarLabel }]
      : []),
  ]
  for (const { section, text } of titles) {
    const method = text.match(HTTP_METHOD)?.[0]
    const path = text.match(URL_PATH)?.[1]
    if (method || path) {
      add(
        'DW-06e',
        'error',
        section,
        method ?? path!,
        `Title "${text}" names an HTTP method or path. Title the page by what it does, for example "Retrieve fleet status", and keep the method and path in the method and path fields.`,
        `Retitle it like "${titleExample}" and keep "${method ?? path}" in the method and path fields.`
      )
      continue
    }
    const filePath = filePathInTitle(text)
    if (filePath) {
      add(
        'DW-06e',
        'error',
        section,
        filePath,
        `Title "${text}" is or contains a file or folder path ("${clip(filePath)}"). Titles must name what the page explains or lets a reader do in plain words, for example "${titleExample}". Put file and folder paths in the sources field instead.`,
        `Retitle it like "${titleExample}" and move "${clip(filePath)}" to sources.`
      )
    }
  }
  if (input.title !== undefined) {
    const title = input.title.trim()
    const titleFinding = (rule: string, match: string, fixHint: string) =>
      add(
        'DW-06',
        'warning',
        'title',
        match,
        `Title "${title}" does not match the shape for a ${kind ?? 'documentation'} page. ${rule} For example: "${titleExample}".`,
        fixHint
      )
    const shape = kind ? TITLE_SHAPES[kind] : undefined
    if (shape && !shape.fits(title))
      titleFinding(shape.rule, title, `Retitle it like "${shape.example}".`)
    if (!kind || !MAINTAINER_KINDS.has(kind)) {
      const banned = title.match(BANNED_TITLE_WORDS)?.[0]
      if (banned)
        titleFinding(
          TITLE_RULE.never,
          banned,
          `Remove "${banned}" and name what the page lets the reader do or know.`
        )
      const identifier = title.match(
        /\b[a-z]{2,}[A-Z]\w*\b|\b[a-z0-9]+_[a-z0-9_]+\b|\b\w+\(\)/
      )?.[0]
      if (identifier && identifier !== 'macOS')
        titleFinding(
          TITLE_RULE.never,
          identifier,
          `Remove "${identifier}" from the title and put it in sources.`
        )
    }
    const capitals = (title.match(/\b[A-Z]{2,}\b/g) ?? []).find(
      (word) => !TITLE_ACRONYMS.has(word) && !HTTP_METHOD.test(word)
    )
    if (capitals)
      titleFinding(
        TITLE_RULE.never,
        capitals,
        `Write "${capitals}" as "${capitals[0]}${capitals.slice(1).toLowerCase()}".`
      )
    if (title.length > 65)
      titleFinding(
        TITLE_RULE.length,
        title,
        'Shorten the title to 65 characters and set sidebarLabel to 1 to 4 words.'
      )
  }

  // DW-07: lede and rule length.
  const ledes: Array<{
    section: string
    text: string
    sentences: number
    words: number
  }> = []
  if (typeof fields.rule === 'string')
    ledes.push({ section: 'rule', text: fields.rule, sentences: 2, words: 45 })
  if (typeof fields.purpose === 'string')
    ledes.push({
      section: 'purpose',
      text: fields.purpose,
      sentences: 5,
      words: 110,
    })
  if (
    typeof fields.description === 'string' &&
    (kind === 'endpoint' || kind === 'sdk-resource')
  )
    ledes.push({
      section: 'description',
      text: fields.description,
      sentences: 2,
      words: 45,
    })
  for (const { heading, body } of sections) {
    const name = normalizeHeading(heading)
    if (name === 'rule')
      ledes.push({ section: heading, text: body, sentences: 2, words: 45 })
    else if (name === 'in plain words' || name === 'overview')
      ledes.push({ section: heading, text: body, sentences: 5, words: 110 })
  }
  for (const lede of ledes) {
    const prose = readerProse(lede.text)
    const sentenceCount = sentencesOf(prose).length
    const wordCount = wordsIn(prose)
    if (sentenceCount > lede.sentences || wordCount > lede.words)
      add(
        'DW-07',
        'warning',
        lede.section,
        prose.split(/[.!?](?:\s|$)/)[0] ?? '',
        `Lede is ${sentenceCount} sentences (${wordCount} words), exceeding the limit (${lede.sentences} sentences, ${lede.words} words). Tighten to plain summary sentences and move details below.`,
        `Keep ${lede.sentences} sentences of at most ${lede.words} words in ${lede.section}; move the rest to a later section.`
      )
  }

  // DW-08: code in reader text. Maintainer kinds are exempt everywhere (D05);
  // Internals/Operations kinds are exempt only on section bodies so title,
  // summary and reader fields are still checked; detail/maintainer fields,
  // fenced code, {% source %}, {% under-the-hood %}, and {% code %} are exempt;
  // {% callout %} and {% steps %} on Guides/Reference pages refuse raw paths/symbols (spec §4.1).
  if (!kind || !MAINTAINER_KINDS.has(kind)) {
    const keepInlineCode = keepInlineCodeForDw08
    const reportCodeFinding = (
      section: string,
      found: string,
      strict: boolean
    ) => {
      add(
        'DW-08',
        strict ? 'error' : 'warning',
        section,
        found,
        `${section} contains code or a file reference ("${clip(found)}"). Readers may not read code. Describe what it does in words, and put "${clip(found)}" in sources, enforcedAt or thrownBy.`,
        `Remove "${clip(found)}" from ${section}, say in words what it does, and add it to sources.`
      )
    }
    const codeFinding = (section: string, text: string, strict: boolean) => {
      const found = firstMatch(
        CODE_REFERENCES,
        readerProse(text, keepInlineCode)
      )
      if (!found) return
      reportCodeFinding(section, found, strict)
    }
    if (input.title !== undefined) codeFinding('title', input.title, true)
    if (input.summary !== undefined) codeFinding('summary', input.summary, true)
    for (const [name, value] of Object.entries(fields)) {
      if (CODE_VALUED_KEYS.has(name)) continue
      if ((fieldTier.get(name) ?? 'reader') !== 'reader') continue
      const strict = name === 'purpose' || name === 'rule'
      const texts = stringsIn(value, name).filter(
        ({ key }) => !CODE_VALUED_KEYS.has(key)
      )
      for (const { text } of texts) {
        const before = findings.length
        codeFinding(name, text, strict)
        if (findings.length > before) break
      }
    }
    if (!isInternalsOrOperationsPage(kind, fields)) {
      for (const { heading, body } of readerSections) {
        if (!body) continue
        const signals = signalsFor(body)
        let refusedSection = false
        for (const strictBlock of signals.strictProse) {
          const found = firstMatch(CODE_REFERENCES, strictBlock.text)
          if (!found) continue
          reportCodeFinding(heading, found, true)
          refusedSection = true
          break
        }
        if (!refusedSection) {
          const found = firstMatch(CODE_REFERENCES, signals.readerProse)
          if (found) reportCodeFinding(heading, found, false)
        }
      }
    }
  }

  // DW-09: every parameter, attribute and setting has a type and a sentence.
  if (template)
    for (const name of STRUCTURED_LIST_FIELDS) {
      const field = template.fields.find((candidate) => candidate.name === name)
      const value = fields[name]
      if (!field || !Array.isArray(value)) continue
      const wantsType = /\btype\b/.test(field.type)
      const wantsDescription = /\bdescription\b/.test(field.type)
      if (!wantsType && !wantsDescription) continue
      value.forEach((entry, index) => {
        if (!entry || typeof entry !== 'object') return
        const item = entry as Record<string, unknown>
        const label = String(
          item.name ?? item.key ?? item.flag ?? `#${index + 1}`
        )
        const type = typeof item.type === 'string' ? item.type.trim() : ''
        const description =
          typeof item.description === 'string' ? item.description.trim() : ''
        const tautology = normalizeProse(description) === normalizeProse(label)
        if (
          (wantsType && !type) ||
          (wantsDescription &&
            (wordsIn(description) < 4 || placeholder(description) || tautology))
        )
          add(
            'DW-09',
            'warning',
            name,
            label,
            `Field/parameter "${label}" needs both an explicit type and a one-sentence plain-language purpose (at least 4 words, not just repeating "${label}").`,
            `Give "${label}" a type such as "string" and a description such as "The ID of the invoice to send."`
          )
      })
    }

  // DW-10: concrete examples, and quickstarts that a newcomer can follow.
  const exampleMessage =
    'Missing concrete example: add a fenced code block with a language tag (e.g., ```bash or ```ts) showing a real request/command and its output (or a numeric scenario for business-rule).'
  if (depth !== 'basic' && kind) {
    const codeKinds = new Set<string>(['quickstart', 'sdk-method', 'symbol'])
    if (depth === 'extensive') codeKinds.add('endpoint')
    if (codeKinds.has(kind)) {
      const allBodies = sections.map(({ body }) => body).join('\n')
      const tagged =
        /^ {0,3}(?:`{3,}|~{3,})[a-z0-9_+-]+/im.test(allBodies) ||
        sections.some(({ body }) => body !== '' && signalsFor(body).hasTaggedCodeTag)
      const bare = /^ {0,3}(?:`{3,}|~{3,})\s*$/m.test(
        allBodies.replace(
          /^ {0,3}(?:`{3,}|~{3,})[a-z0-9_+-]+[^\n]*\n[\s\S]*?^ {0,3}(?:`{3,}|~{3,})\s*$/gim,
          ''
        )
      )
      const fieldExample = [fields.example, fields.examples].some(
        (value) =>
          (typeof value === 'string' && value.trim() !== '') ||
          (Array.isArray(value) && value.length > 0) ||
          (!!value &&
            typeof value === 'object' &&
            !Array.isArray(value) &&
            Object.keys(value).length > 0)
      )
      if ((!tagged && !fieldExample) || bare)
        add(
          'DW-10',
          'warning',
          'Example',
          bare ? '```' : '',
          exampleMessage,
          'Add a block that starts with ```bash or ```ts and shows a real call and its result.'
        )
    }
    if (kind === 'business-rule') {
      const workedSection = sections.find(
        ({ heading }) => normalizeHeading(heading) === 'worked example'
      )
      const worked = [
        typeof fields.workedExample === 'string' ? fields.workedExample : '',
        workedSection?.body ?? '',
      ].join('\n')
      if (!/\d/.test(worked))
        add(
          'DW-10',
          'warning',
          'Worked example',
          clip(worked),
          exampleMessage,
          'Write one case with real values, for example "Invoice INV-0042 for JMD 25,000 is due 1 March."'
        )
    }
  }
  const thinQuickstart = () =>
    add(
      'DW-10',
      'warning',
      'Quickstart',
      '',
      'The quickstart has fewer than two steps or no expected result.',
      'Write the steps a newcomer follows and what they see when it works.'
    )
  for (const { heading, body } of sections)
    if (
      kind !== 'quickstart' &&
      /^quickstart$/i.test(heading) &&
      !isDocsPlaceholder(body) &&
      !/^\s*quickstart:[a-z0-9._/-]+\s*$/i.test(body) &&
      (countMarkdownSteps(body) < 2 || !hasQuickstartResultText(body))
    )
      thinQuickstart()
  if (kind === 'quickstart' && quickstartIsThin(fields, sections))
    thinQuickstart()

  // DW-11: headings from the kind's template only. DW-12: order and structure.
  if (template) {
    const allowed = template.sections.map(normalizeHeading)
    let lastIndex = -1
    const ordered = new Set<string>()
    for (const { heading } of sections) {
      const name = normalizeHeading(heading)
      // A repeated heading is reported once, as MD024 below.
      if (ordered.has(name)) continue
      ordered.add(name)
      const index = allowed.indexOf(name)
      const permitted =
        index >= 0 ||
        DETAIL_HEADINGS.includes(name) ||
        (kind === 'integration' && /^connect\b/.test(name)) ||
        kind === 'workflow'
      if (!permitted) {
        add(
          'DW-11',
          'error',
          heading,
          heading,
          `Heading "${heading}" is not one of this page kind's headings: ${template.sections.join(', ')}. Move the text under the closest of them.`,
          `Rename "${heading}" to one of: ${template.sections.join(', ')}.`
        )
        continue
      }
      if (index < 0) continue
      if (index < lastIndex)
        add(
          'DW-12',
          'warning',
          heading,
          heading,
          `Heading structure error (order): "${heading}" comes after "${template.sections[lastIndex]}". Use ## for top-level sections and ### for subsections without skipping levels.`,
          `Put the sections in this order: ${template.sections.join(', ')}.`
        )
      lastIndex = Math.max(lastIndex, index)
    }
  }
  const seenHeadings = new Set<string>()
  for (const { heading, body } of sections) {
    const name = normalizeHeading(heading)
    if (seenHeadings.has(name))
      add(
        'DW-12',
        'warning',
        heading,
        heading,
        `Heading structure error (MD024): "${heading}" appears twice. Use ## for top-level sections and ### for subsections without skipping levels.`,
        `Merge the two "${heading}" sections into one.`
      )
    seenHeadings.add(name)
    let level = 2
    for (const line of proseOutsideFences(body).split('\n')) {
      const marker = line.match(/^(#{1,6})\s+\S/)
      if (!marker) continue
      const next = marker[1]!.length
      if (next === 1)
        add(
          'DW-12',
          'warning',
          heading,
          line,
          `Heading structure error (MD025): "${clip(line)}" is a page title inside a section. Use ## for top-level sections and ### for subsections without skipping levels.`,
          `Change "${clip(line)}" to a ### heading or remove it; the page title is the title field.`
        )
      else if (next > level + 1)
        add(
          'DW-12',
          'warning',
          heading,
          line,
          `Heading structure error (MD001): "${clip(line)}" skips from level ${level} to level ${next}. Use ## for top-level sections and ### for subsections without skipping levels.`,
          `Change "${clip(line)}" to level ${level + 1}.`
        )
      if (next > 1) level = next
    }
  }

  // DW-13: prose that repeats the summary or a field shown in the same section.
  const summaryText = normalizeProse(input.summary ?? '')
  for (const { heading, body } of sections) {
    const prose = normalizeProse(proseOutsideFences(body))
    if (prose.length < 20) continue
    const sameSection = (template?.fields ?? [])
      .filter(
        (field) => normalizeHeading(field.section) === normalizeHeading(heading)
      )
      .map((field) => ({ name: field.name, value: fields[field.name] }))
      .filter(
        (entry): entry is { name: string; value: string } =>
          typeof entry.value === 'string'
      )
    const repeated = [
      ...(summaryText ? [{ name: 'summary', value: summaryText }] : []),
      ...sameSection.map(({ name, value }) => ({
        name,
        value: normalizeProse(value),
      })),
    ].find(({ value }) => value !== '' && value.includes(prose))
    if (repeated)
      add(
        'DW-13',
        'warning',
        heading,
        repeated.name,
        `Section prose repeats structured field "${repeated.name}" verbatim. Leave the prose section empty (D32 renders the field automatically) or add distinct clarifying context.`,
        `Remove the repeated text from "${heading}"; ${repeated.name} already shows it.`
      )
  }

  // DW-14: "we", future tense, filler and long sentences in reader prose.
  const styleTexts = [
    ...(input.summary
      ? [{ section: 'summary', text: input.summary, long: 35 }]
      : []),
    ...(['purpose', 'rule'] as const).flatMap((name) =>
      typeof fields[name] === 'string'
        ? [{ section: name, text: fields[name] as string, long: 45 }]
        : []
    ),
    ...readerSections.map(({ heading, body }) => ({
      section: heading,
      text: body,
      long: ['rule', 'in plain words'].includes(normalizeHeading(heading))
        ? 45
        : 35,
    })),
  ]
  for (const { section, text, long } of styleTexts) {
    const prose = readerProse(text, false)
    const checks: Array<[string, string | undefined, string]> = [
      [
        'we',
        prose.match(/\b(?:we|we're|we've|our|ours|let's)\b/i)?.[0] ??
          prose.match(/\bus\b/)?.[0],
        'Name who acts: "876 Invoice sends…" or "You send…".',
      ],
      [
        'will',
        kind === 'how-to' ? undefined : prose.match(/\bwill\b/i)?.[0],
        'Use the present tense: "sends", not "will send".',
      ],
      [
        'filler',
        prose.match(/\b(?:obviously|basically|simply|easily)\b/i)?.[0],
        'Delete the word; the sentence reads the same without it.',
      ],
      [
        'sentence-length',
        sentencesOf(prose).find((sentence) => wordsIn(sentence) > long),
        `Split the sentence into sentences of at most ${long} words.`,
      ],
    ]
    for (const [code, match, fixHint] of checks)
      if (match)
        add(
          'DW-14',
          'warning',
          section,
          match,
          `Style warning (${code}): found "${clip(match)}". Use present tense and direct third/second person (for example, "The server returns..." instead of "We will return...").`,
          fixHint
        )
  }

  return [
    ...findings.filter((finding) => finding.severity === 'error'),
    ...findings.filter((finding) => finding.severity === 'warning'),
  ]
}

/** D34: a quickstart page needs two steps and an expected result. */
function quickstartIsThin(
  fields: Record<string, unknown>,
  sections: Array<{ heading: string; body: string }>
): boolean {
  const stepsSection = sections.find(({ heading }) =>
    /^(?:steps|quickstart)$/i.test(heading)
  )
  const resultSection = sections.find(({ heading }) =>
    /^(?:result|expected result|output|verify|what you see|check it works)$/i.test(
      heading
    )
  )
  const stepsMarkdown =
    stepsSection?.body ?? sections.map(({ body }) => body).join('\n')
  const stepCount = Array.isArray(fields.steps)
    ? (fields.steps as unknown[]).filter(
        (item) =>
          item !== null &&
          item !== undefined &&
          (typeof item !== 'string' ||
            (item.trim() !== '' && !isDocsPlaceholder(item)))
      ).length
    : countMarkdownSteps(stepsMarkdown)
  const fieldResult =
    typeof fields.result === 'string' ? fields.result.trim() : ''
  const hasExpectedResult =
    fields.result !== undefined
      ? fieldResult !== '' &&
        !isDocsPlaceholder(fieldResult) &&
        !/^(?:unknown|n\/?a|tbd|todo)\.?$/i.test(fieldResult)
      : (resultSection !== undefined &&
          resultSection.body.trim() !== '' &&
          !isDocsPlaceholder(resultSection.body)) ||
        hasQuickstartResultText(stepsMarkdown)
  return stepCount < 2 || !hasExpectedResult
}

/**
 * Readiness (Maintain's "Needs rewriting"): the findings `lintDocsUnit`
 * returns for a stored page, except missing fields, which readiness already
 * reports as incomplete.
 */
export function lintUnitWarnings(input: DocsUnitLintInput): DocsUnitFinding[] {
  const template = isKnownKind(input.kind)
    ? DOCS_TEMPLATES[input.kind]
    : undefined
  return lintDocsUnit(input, template, 'standard').filter(
    (finding) => finding.ruleId !== 'DW-03'
  )
}
