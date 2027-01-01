/**
 * 876 Projects Work Structure v3 — validation and advisory lints.
 *
 * Warnings are returned to the model at mutation time. They never silently
 * delete or rewrite user work. Pattern lists are owned and version-controlled
 * by the Projects server; this module is that canonical owner.
 */

import { ISSUE_KEY_PATTERN } from './agent-work-name.js'

export type LintSeverity = 'warning'

export type WorkLint = {
  code: string
  severity: LintSeverity
  message: string
  itemIndex?: number
}

// ---------------------------------------------------------------------------
// Server-owned bookkeeping patterns
// ---------------------------------------------------------------------------

/**
 * Case-insensitive substrings that mark a task as tracking/runtime
 * mechanics rather than user work. Matched against the normalized title.
 */
export const BOOKKEEPING_PATTERNS = [
  'live lease',
  'verify live',
  'live presence',
  'observer heartbeat',
  'check observer',
  'renew observer',
  'register run',
  'register execution',
  'create run',
  'create issue',
  'create goal',
  'upload plan',
  'sync todos',
  'sync tasks',
  'sync projects',
  'reconcile projects',
  'reconcile tracking',
  'read back projects',
  'readback',
  'mcp connection',
  'check mcp',
  'ensure mcp',
  'read guide',
  'read the guide',
  'agent guide',
  'handoff record exists',
  'confirm handoff',
  'verify handoff',
  'update tracking status',
  'mark todo completed',
  'poll live',
  'tracking-status',
] as const

export function isBookkeepingTitle(title: string): boolean {
  const normalized = title.toLowerCase()
  return BOOKKEEPING_PATTERNS.some((pattern) => normalized.includes(pattern))
}

/** Substrings that indicate blocker/permission prose inside a title. */
export const PERMISSION_IN_TITLE_PATTERNS = [
  'waiting for approval',
  'waiting on approval',
  'need permission',
  'needs permission',
  'request permission',
  'blocked by',
  'blocked on',
  'ask the user',
  'ask user for',
  'pending approval',
] as const

export function hasPermissionInTitle(title: string): boolean {
  const normalized = title.toLowerCase()
  return PERMISSION_IN_TITLE_PATTERNS.some((pattern) =>
    normalized.includes(pattern)
  )
}

/** Substrings that indicate a side request rather than Run work. */
export const SIDE_REQUEST_PATTERNS = [
  'answer whether',
  'answer if',
  'explain how',
  'explain why',
  'write a review file',
  'write a summary file',
  'ad hoc',
  'ad-hoc',
] as const

export function looksLikeSideRequest(title: string): boolean {
  const normalized = title.toLowerCase()
  return SIDE_REQUEST_PATTERNS.some((pattern) => normalized.includes(pattern))
}

// ---------------------------------------------------------------------------
// Task lints
// ---------------------------------------------------------------------------

export const TASK_LIST_LARGE_THRESHOLD = 12

export type TaskLintInput = {
  title: string
  activeForm?: string | null
  content?: string | null
}

const STRUCTURAL_TASK_WRAPPER =
  /^\s*(?:(?:implement(?:ing)?|complet(?:e|ing)|execut(?:e|ing)|handl(?:e|ing)|work(?:ing)?\s+on|do(?:ing)?)\s+)?(?:phase|stage|step|wave|pass)\s*(?:#?\d+|[ivxlcdm]+)(?:\s*[:\-–—.)]\s*|\s+|$)/i

export function hasStructuralTaskWrapper(value: string): boolean {
  return STRUCTURAL_TASK_WRAPPER.test(value)
}

/** Validate the entire semantic snapshot before performing any writes. */
export function validateSemanticTasks(tasks: TaskLintInput[]): WorkLint[] {
  return tasks.flatMap((task, itemIndex) =>
    (['title', 'activeForm', 'content'] as const).flatMap((field) => {
      const value = task[field]
      return value && hasStructuralTaskWrapper(value)
        ? [
            {
              code: 'TASK_STRUCTURAL_WRAPPER',
              severity: 'warning' as const,
              itemIndex,
              message: `Task ${itemIndex + 1} ${field}: "${value}". Task titles describe the action/result, not the plan position. Instead of "Implement phase 2: add task mirroring", use "Mirror native harness todos into stable Projects Tasks". Keep Phase 2 in the Issue Plan or Step metadata.`,
            },
          ]
        : []
    })
  )
}

/** Model class hints cannot promote bookkeeping or invalid titles into progress. */
export function effectiveTaskProjection(
  task: TaskLintInput & { taskClass?: string | null },
  trackingSystemWork = false
) {
  const lintCodes = lintTaskList([task], { trackingSystemWork })
    .filter((lint) =>
      [
        'BOOKKEEPING_TASK',
        'TASK_STRUCTURAL_WRAPPER',
        'PERMISSION_IN_TITLE',
        'SIDE_REQUEST',
      ].includes(lint.code)
    )
    .map((lint) => lint.code)
  const effectiveTaskClass = lintCodes.includes('BOOKKEEPING_TASK')
    ? 'system'
    : (task.taskClass ?? 'work')
  return {
    effectiveTaskClass,
    headlineEligible: effectiveTaskClass !== 'system' && lintCodes.length === 0,
    lintCodes,
  }
}

function normalizeTaskTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/\s*\(task\s*\d+\)\s*$/i, '')
    .replace(/[….]+$/, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function looksTemplated(titles: string[]): boolean {
  if (titles.length < 3) return false
  const verbs = titles.map((title) =>
    title.trim().split(/\s+/)[0]?.toLowerCase()
  )
  const [first] = verbs
  return verbs.every((verb) => verb === first)
}

/**
 * Advisory lints for a task list. Never blocks the mutation; the caller
 * attaches the returned warnings to the tool response.
 */
export function lintTaskList(
  tasks: TaskLintInput[],
  options?: { trackingSystemWork?: boolean }
): WorkLint[] {
  const lints: WorkLint[] = validateSemanticTasks(tasks)
  const seen = new Map<string, number>()

  tasks.forEach((task, index) => {
    const visibleText = [task.title, task.content, task.activeForm]
      .filter(Boolean)
      .join(' ')
    const normalized = normalizeTaskTitle(task.title)
    const firstSeen = seen.get(normalized)
    if (firstSeen !== undefined)
      lints.push({
        code: 'DUPLICATE_TASK',
        severity: 'warning',
        message: `Task ${index + 1} duplicates task ${firstSeen + 1}: "${task.title}". Rewording keeps identity; remove the duplicate.`,
        itemIndex: index,
      })
    else seen.set(normalized, index)

    if (!options?.trackingSystemWork && isBookkeepingTitle(visibleText))
      lints.push({
        code: 'BOOKKEEPING_TASK',
        severity: 'warning',
        message: `Task ${index + 1} looks like Projects/tracking mechanics, not user work: "${task.title}". Keep runtime detail in Delivery.`,
        itemIndex: index,
      })

    if (hasPermissionInTitle(visibleText))
      lints.push({
        code: 'PERMISSION_IN_TITLE',
        severity: 'warning',
        message: `Task ${index + 1} carries blocker/permission prose in its title. Move the reason to blocked status metadata.`,
        itemIndex: index,
      })

    if (looksLikeSideRequest(visibleText))
      lints.push({
        code: 'SIDE_REQUEST',
        severity: 'warning',
        message: `Task ${index + 1} looks like a side request, not work of the active Run. Handle it separately instead of polluting Run progress.`,
        itemIndex: index,
      })
  })

  if (tasks.length > TASK_LIST_LARGE_THRESHOLD)
    lints.push({
      code: 'TASK_LIST_LARGE',
      severity: 'warning',
      message: `Task list has ${tasks.length} items; aim for roughly 3–8 semantic tasks. Split the Issue or fold mechanics into Delivery.`,
    })

  if (looksTemplated(tasks.map((task) => task.title)))
    lints.push({
      code: 'TEMPLATED_TASKS',
      severity: 'warning',
      message:
        'Tasks look templated (same leading verb throughout). Write concrete action–object–result titles instead.',
    })

  return lints
}

// ---------------------------------------------------------------------------
// Issue, Goal and Brief writing checks
// ---------------------------------------------------------------------------

export type RecordWritingFinding = {
  severity: 'error' | LintSeverity
  field: 'title' | 'description' | 'summary'
  message: string
}

const labelCode = /\b(?:P\d+[a-z]?|[MG]\d+|R-[A-Z]|Wave[ \t]+\d+)\b:?/gi
const ticketKey = new RegExp(`${ISSUE_KEY_PATTERN}:?`, 'g')
const bracketedTag = /\[(?!\s*\])[^\][\r\n]+\](?!\(|\[)/g
const typePrefix =
  /\b(?:Audit|Gap|Research|Feature|Bug|Enhancement|Refactor|Documentation|Testing|Task|Issue|Goal|Brief|Plan|Report|Decision|OPEN):/gi
const effortWord = '(?:low|medium|high|xhigh|max)'
const modelName =
  '(?:(?:Codex|GPT[- ]?\\d+(?:\\.\\d+)*)(?:\\s+Sol)?|Sonnet|Opus|Claude\\d*|Gemini(?:\\s+(?:Neon|Hydrogen))?|agy(?:N|\\d+)?|OpenCode|Cline|Haiku|Grok|Fable|Antigravity)'
// A run note: it belongs in run settings, so it is rejected.
const runNotePatterns = [
  new RegExp(
    `\\b${modelName}(?:[ \\t,]+[\\w.-]+){0,3}?[ \\t,]+${effortWord}\\b`,
    'gi'
  ),
  /\bsystemd\s+unit\b(?:\s+[\w@.-]+)?/gi,
  /\b(?:account|model|harness|unit)[ \t]*[:=][ \t]*[\w@.-]+/gi,
]
// Any other model or harness mention is allowed but flagged.
const modelMentionPattern = new RegExp(
  `\\b(?:${modelName}|[\\w@.-]+\\.service(?![.\\w-]))\\b`,
  'gi'
)
/** Sections that report what was observed; their text is evidence, not run settings. */
const evidenceHeading =
  /^(?:actual(?:\s+behaviou?r)?|observed(?:\s+behaviou?r)?|environment|evidence|steps\s+to\s+reproduce|reproduction|logs?|output|what\s+happened)\b/i

type RecordSection = { heading: string | null; text: string; evidence: boolean }

/**
 * A description split at its Markdown headings. Quoted evidence (fenced code,
 * inline code and block quotes) is blanked out of every section, so only the
 * record's own prose is checked for run details.
 */
function recordSections(text: string): RecordSection[] {
  const sections: RecordSection[] = []
  let current: RecordSection = { heading: null, text: '', evidence: false }
  let fenced = false
  for (const line of text.split('\n')) {
    if (/^\s*(?:```|~~~)/.test(line)) {
      fenced = !fenced
      continue
    }
    if (fenced) continue
    const heading = /^#{1,6}\s+(.+?)\s*#*\s*$/.exec(line)?.[1]
    if (heading) {
      sections.push(current)
      const name = heading.replace(/[*_`:]+/g, '').trim()
      current = { heading: name, text: '', evidence: evidenceHeading.test(name) }
      continue
    }
    if (/^\s*>/.test(line)) continue
    current.text += `${line.replace(/`[^`\n]*`/g, ' ')}\n`
  }
  sections.push(current)
  return sections.filter((section) => section.text.trim())
}

const outcomeClaim =
  /\b(?:deployed and verified|works|match(?:es)? the code|audited|is complete|are complete|tests pass)\s*[.!]?$/i

export const ISSUE_SUMMARY_MAX_RECOMMENDED = 140

const SUMMARY_CODE_PATTERN =
  /`[^`\r\n]+`|(?:^|\s)\/(?:api|v\d+|src|apps|packages|sdk|cli)\/[^\s]+|\b(?:apps|packages|src|sdk|cli)\/[^\s]+\.[a-z0-9]{1,6}\b|<[A-Z][A-Za-z0-9]*\b|\{\s*[a-zA-Z_][\w]*\s*:/
const SUMMARY_META_POINTER_PATTERN =
  /^(?:phase|step|wave)\s+\d+[a-z]?\s+(?:of|in)\b/i

function contentWords(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, ' ')
    .split(/\s+/)
    .filter((word) => word.length > 2)
}

function summaryRestatesTitle(title: string, summary: string): boolean {
  const titleWords = new Set(contentWords(title))
  if (titleWords.size < 3) return false
  const stripped = summary.replace(
    /^(?:adds?|fixes?|updates?|implements?|supports?|provides?|creates?|builds?|enables?)\s+/i,
    ''
  )
  const summaryWords = contentWords(stripped)
  if (summaryWords.length === 0) return false
  const overlap = summaryWords.filter((word) => titleWords.has(word)).length
  return (
    overlap / summaryWords.length >= 0.8 &&
    summaryWords.length <= titleWords.size + 2
  )
}

export function lintIssueSummary(
  title: string | undefined,
  summary: string | null | undefined
): WorkLint[] {
  const text = summary?.trim()
  if (!text) return []
  const lints: WorkLint[] = []
  if (text.length > ISSUE_SUMMARY_MAX_RECOMMENDED) {
    lints.push({
      code: 'SUMMARY_TOO_LONG',
      severity: 'warning',
      message: `Issue summary is ${text.length} characters; keep it to one sentence (at most ~${ISSUE_SUMMARY_MAX_RECOMMENDED} characters) so it fits on one-line cards — see projects/writing.`,
    })
  }
  if (SUMMARY_CODE_PATTERN.test(text)) {
    lints.push({
      code: 'SUMMARY_CONTAINS_CODE',
      severity: 'warning',
      message:
        'Issue summary contains inline code, file/route paths or snippets; write plain words and move technical detail to the description — see projects/writing.',
    })
  }
  if (SUMMARY_META_POINTER_PATTERN.test(text)) {
    lints.push({
      code: 'SUMMARY_META_POINTER',
      severity: 'warning',
      message:
        'Issue summary points to a plan phase instead of describing the work; state what is broken or what is added — see projects/writing.',
    })
  }
  if (title && summaryRestatesTitle(title, text)) {
    lints.push({
      code: 'SUMMARY_RESTATES_TITLE',
      severity: 'warning',
      message:
        'Issue summary repeats the title; add what is wrong or why it matters — see projects/writing.',
    })
  }
  return lints
}

function isFilePointer(text: string): boolean {
  const pointer = text
    .replace(/^(?:see|refer to|brief|file(?: path)?|path)[ \t]*:?[ \t]+/i, '')
    .replace(/\.$/, '')
  const wrapped = pointer.match(
    /^(?:`([^`\r\n]+)`|<([^<>\r\n]+)>|\[[^\]\r\n]+\]\(([^)\r\n]+)\))$/
  )
  const target = wrapped?.[1] ?? wrapped?.[2] ?? wrapped?.[3] ?? pointer
  return (
    (wrapped !== null || !/\s/.test(target)) &&
    !/[\r\n<>]/.test(target) &&
    !/^https?:\/\/[^/]+$/i.test(target) &&
    /(?:\.[a-z][a-z0-9]{0,11}|(?:^|[\\/])(?:README|Dockerfile|Makefile))(?::\d+(?::\d+)?|#[^\s]+)?$/i.test(
      target
    )
  )
}

export function checkRecordWriting(
  kind: 'issue' | 'goal' | 'brief',
  input: {
    title?: string
    description?: string | null
    summary?: string | null
  }
): RecordWritingFinding[] {
  const findings: RecordWritingFinding[] = []
  for (const field of ['title', 'description', 'summary'] as const) {
    const text = input[field]?.trim()
    if (!text) continue
    // Markdown formatting on an opening label does not make it prose.
    const opening = text.replace(
      /^(?:(?:#{1,6}|>|[-+*](?:\s+\[[ xX]\])?|\d+[.)])\s+)+/u,
      ''
    )
    const labelText = field === 'title' ? text : opening.replace(/^[*_`]+/, '')
    const labels = new Set(
      [labelCode, ticketKey, bracketedTag, typePrefix].flatMap((pattern) =>
        [...labelText.matchAll(pattern)]
          .filter((match) => field === 'title' || match.index === 0)
          .map((match) => match[0])
      )
    )
    for (const label of labels) {
      findings.push({
        severity: 'error',
        field,
        message: `${field.toUpperCase()}_LABEL_CODE: remove ${JSON.stringify(label)} — see projects/titles`,
      })
    }

    if (kind !== 'brief') {
      // Evidence sections and quotes describe observed agents, not this record's run.
      const sections =
        field === 'description'
          ? recordSections(text).filter((section) => !section.evidence)
          : [{ heading: null, text, evidence: false }]
      for (const section of sections) {
        const where = section.heading
          ? `the "${section.heading}" section`
          : `the ${field}`
        const notes = new Set(
          runNotePatterns.flatMap((pattern) =>
            [...section.text.matchAll(pattern)].map((match) => match[0])
          )
        )
        for (const note of notes) {
          findings.push({
            severity: 'error',
            field,
            message: `RECORD_RUN_DETAIL: move ${JSON.stringify(note)} from ${where} to run settings, or quote it as evidence — see projects/writing`,
          })
        }
        const mentions = new Set(
          [...section.text.matchAll(modelMentionPattern)]
            .map((match) => match[0])
            .filter((mention) => ![...notes].some((n) => n.includes(mention)))
        )
        for (const mention of mentions) {
          findings.push({
            severity: 'warning',
            field,
            message: `RECORD_MODEL_MENTION: ${JSON.stringify(mention)} in ${where} belongs in run settings unless the work is about it — see projects/writing`,
          })
        }
      }
    }

    if (field !== 'title' && isFilePointer(opening)) {
      findings.push({
        severity: 'error',
        field,
        message:
          'DESCRIPTION_FILE_POINTER: describe the work in plain words — see projects/writing',
      })
    }
    if (field === 'title' && outcomeClaim.test(text)) {
      findings.push({
        severity: 'warning',
        field,
        message:
          'TITLE_OUTCOME_CLAIM: name the work and move the outcome to acceptance criteria — see projects/titles',
      })
    }
    if (kind === 'issue' && field === 'summary') {
      for (const lint of lintIssueSummary(input.title, text)) {
        findings.push({
          severity: 'warning',
          field: 'summary',
          message: `${lint.code}: ${lint.message}`,
        })
      }
    }
  }
  return findings
}

/** A heading a record needs, and the headings that count as it. */
export type NeededHeading = { heading: string; matches: RegExp }

/** Needed headings that count only under their own name, as `##` or `###`. */
const named = (...headings: string[]): NeededHeading[] =>
  headings.map((heading) => ({
    heading,
    matches: new RegExp(`^#{2,3}[ \\t]+${heading}[ \\t]*\\r?$`, 'im'),
  }))

/** An Issue description longer than this needs an Objective and a Goal. */
export const LONG_ISSUE_DESCRIPTION = 300

/**
 * The headings of each kind of record: the ones its check needs, the ones
 * available, and one short valid example. `projects_describe` shows this
 * table and the checks read it, so the two cannot differ.
 */
export const RECORD_HEADINGS: Readonly<
  Record<
    string,
    {
      needs: readonly NeededHeading[]
      /** The headings are needed only in a body longer than this. */
      needsOver?: number
      sections: readonly string[]
      example: string
    }
  >
> = {
  'issue:bug': {
    needs: named('Steps to reproduce', 'Expected behaviour', 'Actual behaviour'),
    sections: ['Summary', 'Steps to reproduce', 'Expected behaviour', 'Actual behaviour', 'Impact', 'Environment'],
    example: '## Steps to reproduce\n1. Open a customer.\n\n## Expected behaviour\nThe list keeps its filters.\n\n## Actual behaviour\nThe filters are cleared.',
  },
  'issue:feature': {
    needs: named('Problem or use case', 'Proposed capability'),
    sections: ['Problem or use case', 'Proposed capability', 'Alternatives considered', 'Context'],
    example: '## Problem or use case\nSupport staff cannot find a customer by phone number.\n\n## Proposed capability\nThe customer search also looks at phone numbers.',
  },
  'issue:enhancement': {
    needs: [],
    sections: ['Current behaviour', 'Proposed change', 'Context'],
    example: '## Current behaviour\nThe list shows 20 rows.\n\n## Proposed change\nLet people choose 50 or 100.',
  },
  'issue:refactor': {
    needs: [],
    sections: ['Current structure', 'Target structure', 'Constraints'],
    example: '## Current structure\nTwo copies of the price rules.\n\n## Target structure\nOne shared module.',
  },
  'issue:research': {
    needs: [],
    sections: ['Question', 'Scope', 'Output expected'],
    example: '## Question\nWhich search index fits 2 million customers?\n\n## Output expected\nA short comparison.',
  },
  'issue:documentation': {
    needs: [],
    sections: ['Topic', 'Audience', 'Sources'],
    example: '## Topic\nImporting customers.\n\n## Audience\nSupport staff.',
  },
  'issue:testing': {
    needs: [],
    sections: ['Behaviour to cover', 'Gaps today'],
    example: '## Behaviour to cover\nRefunds over the card limit.\n\n## Gaps today\nNo test refuses one.',
  },
  issue: {
    needs: named('Objective'),
    needsOver: LONG_ISSUE_DESCRIPTION,
    sections: ['Objective', 'Requirements', 'Acceptance criteria', 'Out of scope'],
    example: 'Customers can filter the list by status and priority, and the filters stay after a reload.',
  },
  goal: {
    needs: named('Summary', 'Success measures', 'Out of scope'),
    sections: ['Summary', 'Success measures', 'Out of scope'],
    example: '## Summary\nSupport staff find any customer in one search.\n\n## Success measures\nNine in ten searches find the customer first.\n\n## Out of scope\nSearch across organizations.',
  },
  plan: {
    needs: [],
    sections: ['Summary', 'Current evidence', 'Target architecture', 'Contracts and data model', 'Decisions', 'Phases', 'Out of scope', 'Risks and open questions', 'Verification'],
    example: '## Summary\nOne search for customers across all lists.\n\n## Phases\n| Phase | Workstream | Issue | Brief | Depends on |',
  },
  brief: {
    needs: [
      {
        heading: 'Target design',
        matches: /^#{2,3}\s+(?:target\s+design|target\s+shape|target|contracts|interfaces|api\s+contracts|requirements)\b/im,
      },
      {
        heading: 'Tests to write',
        matches: /^#{2,3}\s+(?:tests\s+to\s+write|tests|test\s+cases)\b/im,
      },
    ],
    sections: ['Objective', 'Scope', 'Current code', 'Target design', 'Steps', 'Tests to write', 'Constraints', 'Acceptance criteria', 'Verification'],
    example: '## Objective\nThe customer list keeps its filters.\n\n## Target design\n`useListFilters()` stores them in the URL.\n\n## Tests to write\n`list-filters.test.ts`: a reload keeps status=open.',
  },
  decision: {
    needs: [],
    sections: ['Context', 'Decision', 'Rationale', 'Alternatives considered', 'Consequences'],
    example: '## Context\nTwo search indexes were tried.\n\n## Decision\nUse the database index.',
  },
}

/** The title rule every record follows. */
export const TITLE_RULE =
  'Name the thing in plain sentence case, about 80 characters, without Issue keys, labels, bracketed tags or an outcome claim.'

/** What a write of a record needs besides its headings, by operation. */
export const RECORD_WRITE_RULES: Readonly<Record<string, string>> = {
  'issue.create': `Give a new Issue a summary. When its description is over ${LONG_ISSUE_DESCRIPTION} characters, also link its Goal (goal), or add a line "No Goal: <why>" of at least three words.`,
  'issue.update':
    'A description sent together with the type bug or feature needs the headings of that type.',
  'goal.create': 'Give a new Goal a one-paragraph summary and a description.',
  'goal.update':
    'A summary you send cannot be empty, and a description you send needs its headings.',
}

/** The headings of a kind of record, by Issue type when one is given. */
export function headingsFor(kind: string, type?: string | null) {
  return (
    (type ? RECORD_HEADINGS[`${kind}:${type.toLowerCase()}`] : undefined) ??
    RECORD_HEADINGS[kind]
  )
}

/** The headings a body lacks that its kind of record needs. */
export function missingHeadings(
  kind: string,
  body: string,
  type?: string | null
): NeededHeading[] {
  const rule = headingsFor(kind, type)
  if (!rule || (rule.needsOver && [...body].length <= rule.needsOver)) return []
  return rule.needs.filter((needed) => !needed.matches.test(body))
}

/** True when a line gives the reason for having no Goal in three words or more. */
const saysWhyNoGoal = (description: string) =>
  description
    .split(/\r?\n/)
    .some(
      (line) =>
        /^No Goal:/i.test(line) &&
        (line.slice('No Goal:'.length).match(/[\p{L}\p{N}]\S*/gu) ?? []).length >= 3
    )

const quoted = (headings: readonly NeededHeading[]) =>
  headings.map(({ heading }) => `"## ${heading}"`).join(', ')

/**
 * What keeps one create or update of a Goal or an Issue from being written, or
 * nothing. `eight76 hook record-check` refuses the call with these lines.
 */
export function checkRecordWrite(
  resource: string,
  action: string,
  input: Readonly<Record<string, unknown>>
): string[] {
  const create = action === 'create'
  if (!create && action !== 'update') return []
  const text = (field: string) => {
    const value = input[field]
    return typeof value === 'string' ? value : ''
  }
  const description = text('description')
  const problems: string[] = []

  if (resource === 'goal') {
    if ((create || 'summary' in input) && !text('summary').trim())
      problems.push('Goal needs a one-paragraph summary (summary).')
    if (create || 'description' in input) {
      const missing = missingHeadings('goal', description)
      if (missing.length)
        problems.push(`Goal description needs ${quoted(missing)}.`)
    }
    return problems
  }
  if (resource !== 'issue') return []

  // The server still takes `typeKey`, the earlier name of `type`.
  const type = (text('type').trim() || text('typeKey').trim()).toLowerCase()
  if (create && !text('summary').trim())
    problems.push('Issue needs a plain-language summary (summary).')
  if (!type || type === 'task') {
    if (create && missingHeadings('issue', description).length)
      problems.push(
        `Issue description over ${LONG_ISSUE_DESCRIPTION} characters needs "## Objective", followed by "## Requirements"; a new capability takes type "feature".`
      )
  } else if (
    RECORD_HEADINGS[`issue:${type}`] &&
    (create || 'description' in input)
  ) {
    const missing = missingHeadings('issue', description, type)
    if (missing.length)
      problems.push(`Issue of type ${type} needs ${quoted(missing)}.`)
  }
  if (
    create &&
    [...description].length > LONG_ISSUE_DESCRIPTION &&
    !text('goal').trim() &&
    !saysWhyNoGoal(description)
  )
    problems.push('Link its Goal (goal), or add a line "No Goal: <why>".')
  return problems
}
const NON_CANONICAL_HEADINGS: readonly { pattern: RegExp; replace: string }[] =
  [
    { pattern: /^#{2,3}\s+done\s+when\s*$/im, replace: 'Acceptance criteria' },
    { pattern: /^#{2,3}\s+files\s+touched\s*$/im, replace: 'Changed files' },
    { pattern: /^#{2,3}\s+proof\s*$/im, replace: 'Verification' },
    { pattern: /^#{2,3}\s+work\s+performed\s*$/im, replace: 'Changed files' },
  ]

/** Advisory code-level checks for implementation Briefs (PROJ-279) and canonical headings. */
export function lintBriefStructure(bodyMarkdown: string): WorkLint[] {
  const lints: WorkLint[] = []
  const missing = new Set(
    missingHeadings('brief', bodyMarkdown).map(({ heading }) => heading)
  )
  if (missing.has('Target design'))
    lints.push({
      code: 'BRIEF_MISSING_TARGET_DESIGN',
      severity: 'warning',
      message:
        'Implementation Brief has no Target design section (exact fields, types, signatures, routes or behaviour tables) — see projects/templates.',
    })
  if (missing.has('Tests to write'))
    lints.push({
      code: 'BRIEF_MISSING_TESTS',
      severity: 'warning',
      message:
        'Implementation Brief has no Tests to write section naming test files, cases and expected values — see projects/templates.',
    })
  for (const rule of NON_CANONICAL_HEADINGS) {
    const match = bodyMarkdown.match(rule.pattern)
    if (match) {
      lints.push({
        code: 'NON_CANONICAL_HEADING',
        severity: 'warning',
        message: `Use canonical heading "## ${rule.replace}" instead of "${match[0].trim()}" — see projects/writing.`,
      })
    }
  }
  return lints
}

// ---------------------------------------------------------------------------
// Issue lints
// ---------------------------------------------------------------------------

export type IssueLintInput = {
  title: string
  description?: string | null
  summary?: string | null
  userSuppliedTitle?: boolean
}

const INTERNAL_JARGON_PATTERNS = [
  'reconciler',
  'lease retirement',
  'edge-triggered',
  'adapter fixes',
  'otlp ingestion',
  'lineage observation',
] as const

function bundlesResults(title: string): boolean {
  const separators = title.split(/,|;|\band\b/i).filter((part) => part.trim())
  return separators.length >= 3
}

function looksLikePhase(title: string): boolean {
  return hasStructuralTaskWrapper(title)
}

function containsJargon(title: string): string | null {
  const normalized = title.toLowerCase()
  return (
    INTERNAL_JARGON_PATTERNS.find((pattern) => normalized.includes(pattern)) ??
    null
  )
}

function descriptionRestatesTitle(title: string, description: string): boolean {
  const titleWords = new Set(
    title
      .toLowerCase()
      .split(/\s+/)
      .filter((word) => word.length > 3)
  )
  if (titleWords.size === 0) return false
  const descriptionWords = description.toLowerCase().split(/\s+/)
  const overlap = descriptionWords.filter((word) => titleWords.has(word)).length
  return overlap / Math.max(descriptionWords.length, 1) > 0.6
}

const PROCEDURE_MARKERS = [
  'step 1',
  'phase 0',
  'first, ',
  'then run',
  'implementation plan:',
] as const

function descriptionContainsProcedure(description: string): boolean {
  return contentLooksLikeProcedure(description)
}

/** True when free text carries solution-procedure markers. */
export function contentLooksLikeProcedure(text: string): boolean {
  const normalized = text.toLowerCase()
  return PROCEDURE_MARKERS.some((marker) => normalized.includes(marker))
}

export function lintIssue(input: IssueLintInput): WorkLint[] {
  const lints: WorkLint[] = []

  if (
    /\breport\b|\bwhat i did\b/i.test(
      `${input.title}\n${input.description ?? ''}`
    )
  )
    lints.push({
      code: 'ISSUE_LOOKS_LIKE_RUN_REPORT',
      severity: 'warning',
      message:
        'If this describes agent work already performed, use the execution.report workflow (execution=session id, bodyMarkdown, status="final", result) to attach the report to its Execution and Run, never a new Issue. An independently actionable reporting feature or bug can remain an Issue.',
    })

  if (!input.userSuppliedTitle) {
    if (bundlesResults(input.title))
      lints.push({
        code: 'TITLE_BUNDLES_RESULTS',
        severity: 'warning',
        message:
          'Title bundles multiple independent results. Split into separately shippable Issues.',
      })
    if (looksLikePhase(input.title))
      lints.push({
        code: 'TITLE_LOOKS_LIKE_PHASE',
        severity: 'warning',
        message:
          'Title looks like a plan phase, not a result. State what ships or what is broken.',
      })
    const jargon = containsJargon(input.title)
    if (jargon)
      lints.push({
        code: 'TITLE_INTERNAL_JARGON',
        severity: 'warning',
        message: `Title uses internal jargon ("${jargon}"). Prefer the outside-reader test: can a teammate understand it?`,
      })
  }

  const description = input.description?.trim()
  if (description) {
    if (descriptionRestatesTitle(input.title, description))
      lints.push({
        code: 'DESCRIPTION_RESTATES_TITLE',
        severity: 'warning',
        message:
          'Description restates the title. Add context, why it matters, and acceptance criteria instead.',
      })
    if (descriptionContainsProcedure(description))
      lints.push({
        code: 'DESCRIPTION_CONTAINS_PROCEDURE',
        severity: 'warning',
        message:
          'Description contains solution procedure. Move the procedure to the Issue Plan.',
      })
  }

  if (input.summary) {
    lints.push(...lintIssueSummary(input.title, input.summary))
  }

  return lints
}

// ---------------------------------------------------------------------------
// Goal lints
// ---------------------------------------------------------------------------

export type GoalLintInput = {
  name: string
  contributingIssueCount: number
  duplicatesSingleIssue?: boolean
}

export function lintGoal(input: GoalLintInput): WorkLint[] {
  const lints: WorkLint[] = []
  const name = input.name.trim()

  if (hasStructuralTaskWrapper(name))
    lints.push({
      code: 'GOAL_LOOKS_LIKE_PHASE',
      severity: 'warning',
      message:
        'Goal name looks like a plan phase. Name the observable outcome instead.',
    })

  if (input.contributingIssueCount < 2)
    lints.push({
      code: 'GOAL_SINGLE_ISSUE',
      severity: 'warning',
      message:
        'Goal has fewer than two contributing Issues. Goals group multiple Issues delivering one outcome.',
    })

  if (input.duplicatesSingleIssue)
    lints.push({
      code: 'GOAL_DUPLICATES_ISSUE',
      severity: 'warning',
      message:
        'Goal duplicates a single Issue. Use the Issue alone unless more Issues contribute to the outcome.',
    })

  return lints
}

// ---------------------------------------------------------------------------
// Comment and grouping lints
// ---------------------------------------------------------------------------

/** Ungrouped issues created in one MCP session before warning. */
export const UNGROUPED_ISSUES_THRESHOLD = 3

function headingLines(text: string): string[] {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => /^(?:#{1,6}\s+|\*\*[^*]+\*\*:?\s*$)/.test(line))
    .map((line) =>
      line
        .replace(/^#{1,6}\s+/, '')
        .replace(/\*\*/g, '')
        .replace(/:$/, '')
        .trim()
        .toLowerCase()
    )
}

const NEW_SCOPE_HEADING =
  /^(?:added scope|additional scope|new scope|new tasks|new deliverables|new work items|additional tasks|additional work|follow-up tasks|expanded scope)$/

/** Heading naming new scope, or 3+ numbered items under a scope-ish lead. */
export function commentLooksLikeNewScope(body: string): boolean {
  if (headingLines(body).some((h) => NEW_SCOPE_HEADING.test(h))) return true
  const numbered = body.split('\n').filter((l) => /^\s*\d+[.)]\s+\S/.test(l))
  return (
    numbered.length >= 3 &&
    /\b(?:new|additional|extra)\s+(?:tasks?|deliverables?|work items?|scope)\b|\bwe (?:also )?need to\b/i.test(
      body
    )
  )
}

const PROGRESS_HEADING =
  /^(?:progress|progress update|done so far|status update|next steps|in progress|remaining)$/

/** Progress heading, or a checklist of 3+ task statuses. */
export function commentLooksLikeProgressUpdate(body: string): boolean {
  if (headingLines(body).some((h) => PROGRESS_HEADING.test(h))) return true
  if (/^\s*(?:progress|done so far|next steps)\s*:/im.test(body)) return true
  const checks = body
    .split('\n')
    .filter((l) => /^\s*[-*]\s+\[[ xX]\]\s+\S/.test(l))
  return checks.length >= 3
}

const REPORT_HEADINGS = [
  'summary',
  'verification',
  'changed files',
  'files changed',
  'test results',
  'outcome',
] as const

/** At least two distinct report-style headings (a lone "Summary" is not enough). */
export function commentLooksLikeFinalReport(body: string): boolean {
  const found = new Set(
    headingLines(body).filter((h) =>
      (REPORT_HEADINGS as readonly string[]).includes(h)
    )
  )
  return found.size >= 2
}

export function lintComment(input: { body: string }): WorkLint[] {
  const body = input.body ?? ''
  const lints: WorkLint[] = []
  if (commentLooksLikeNewScope(body))
    lints.push({
      code: 'COMMENT_LOOKS_LIKE_NEW_SCOPE',
      severity: 'warning',
      message:
        'Comment adds new deliverables. Create them with projects_write resource issue action create using this issue as the parent instead of burying scope in a comment.',
    })
  if (commentLooksLikeProgressUpdate(body))
    lints.push({
      code: 'PROGRESS_IN_COMMENT',
      severity: 'warning',
      message:
        'Comment reads like a progress update. Send progress with projects_session update; keep comments for findings and decisions.',
    })
  if (commentLooksLikeFinalReport(body))
    lints.push({
      code: 'REPORT_IN_COMMENT',
      severity: 'warning',
      message:
        'Comment reads like a final report. Attach it with the execution.report workflow instead of an Issue comment.',
    })

  return lints
}

export function lintUngroupedIssues(input: {
  ungroupedCount: number
}): WorkLint[] {
  return input.ungroupedCount >= UNGROUPED_ISSUES_THRESHOLD
    ? [
        {
          code: 'ISSUES_WITHOUT_GROUPING',
          severity: 'warning',
          message: `${input.ungroupedCount} issues created this session with no goal or parent. Group related issues under a goal or a parent issue.`,
        },
      ]
    : []
}
