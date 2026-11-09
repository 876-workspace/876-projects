import { delimitUntrustedExternal } from './external-work-items.js'
import { reportContract, type BriefKind } from './brief-kind.js'

export type BriefMarkdownIssue = {
  identifier: string
  title: string
  description: string | null
  /** 'untrusted-external' when the text came from GitHub. */
  descriptionProvenance?: string | null
}

export type BriefMarkdownRun = {
  number: number
  title: string
  status: string
  strategy: string
  baseBranch: string | null
  workingBranch: string | null
  targets: readonly string[]
}

export type BriefMarkdownStep = {
  id: string
  key: string
  title: string
  descriptionMarkdown: string
  status: string
  position: number
}

export type BriefMarkdownBrief = {
  kind?: BriefKind
  id: string
  key: string
  title: string
  bodyMarkdown: string
  objective?: string | null
  status: string
  stepId: string | null
  scopePaths: readonly string[]
  forbiddenPaths: readonly string[]
  recommendedCapability: string | null
  position: number
}

export type BriefMarkdownDecision = {
  title: string
  decisionMarkdown: string
  rationaleMarkdown: string
  status: string
}

export type BriefMarkdownDependency = {
  fromType: string
  fromId: string
  toType: string
  toId: string
}

export type BriefMarkdownCriterion = {
  description: string
  status: string
  position: number
}

export type BriefMarkdownCheck = {
  name: string
  kind: string
  level: string
  status: string
  summary: string
}

export type BriefMarkdownLink = {
  kind: string
  url: string
  label: string | null
  state: string | null
}

export type BriefInput = {
  issue: BriefMarkdownIssue
  run: BriefMarkdownRun
  steps?: readonly BriefMarkdownStep[]
  briefs?: readonly BriefMarkdownBrief[]
  focusBriefId?: string | null
  decisions?: readonly BriefMarkdownDecision[]
  dependencies?: readonly BriefMarkdownDependency[]
  criteria?: readonly BriefMarkdownCriterion[]
  checks?: readonly BriefMarkdownCheck[]
  developmentLinks?: readonly BriefMarkdownLink[]
}

export const MAX_IMPLEMENTATION_BRIEF_CHARS = 12000

const BODY_CAP = 4000
const LONG_FIELD_CAP = 1000
const REPORT_CAP = 2000

function capMarkdown(markdown: string): string {
  if (markdown.length <= MAX_IMPLEMENTATION_BRIEF_CHARS) return markdown
  const suffix = '\n\n… (truncated)'
  return `${markdown.slice(0, MAX_IMPLEMENTATION_BRIEF_CHARS - suffix.length)}${suffix}`
}

function truncate(value: string, cap: number): string {
  if (value.length <= cap) return value
  return `${value.slice(0, cap)}\n\n… (truncated)`
}

function display(value: string | null | undefined, fallback = '—'): string {
  return value !== null && value !== undefined && value.length > 0
    ? value
    : fallback
}

function bulletList(values: readonly string[], empty: string): string[] {
  if (values.length === 0) return [empty]
  return values.map((value) => `- ${value}`)
}

function nodeLabel(
  type: string,
  id: string,
  steps: readonly BriefMarkdownStep[],
  briefs: readonly BriefMarkdownBrief[]
): string {
  if (type === 'step') {
    const step = steps.find((candidate) => candidate.id === id)
    return step ? `step ${step.key} (${step.title})` : `step ${id}`
  }
  const brief = briefs.find((candidate) => candidate.id === id)
  return brief ? `brief ${brief.key} (${brief.title})` : `brief ${id}`
}

function sortSteps(steps: readonly BriefMarkdownStep[]): BriefMarkdownStep[] {
  return [...steps].sort(
    (left, right) =>
      left.position - right.position || left.id.localeCompare(right.id)
  )
}

function sortBriefs(
  briefs: readonly BriefMarkdownBrief[]
): BriefMarkdownBrief[] {
  return [...briefs].sort(
    (left, right) =>
      left.position - right.position || left.id.localeCompare(right.id)
  )
}

function sortCriteria(
  criteria: readonly BriefMarkdownCriterion[]
): BriefMarkdownCriterion[] {
  return [...criteria].sort(
    (left, right) =>
      left.position - right.position ||
      left.description.localeCompare(right.description)
  )
}

export function formatBrief(input: BriefInput): string {
  const { issue, run } = input
  const steps = sortSteps(input.steps ?? [])
  const briefs = sortBriefs(input.briefs ?? [])
  const decisions = (input.decisions ?? []).filter(
    (decision) => decision.status === 'accepted'
  )
  const dependencies = input.dependencies ?? []
  const criteria = sortCriteria(input.criteria ?? [])
  const checks = input.checks ?? []
  const developmentLinks = input.developmentLinks ?? []
  const focus =
    input.focusBriefId === null || input.focusBriefId === undefined
      ? null
      : (briefs.find((brief) => brief.id === input.focusBriefId) ?? null)

  const sections: string[] = [
    ...(focus?.objective
      ? [`**Objective:** ${truncate(focus.objective, 500)}`, '']
      : []),
    `# ${issue.identifier} run ${run.number} — ${run.title}`,
    '',
    '## Objective',
    '',
    truncate(
      focus ? `${focus.title}\n\n${focus.bodyMarkdown}` : run.title,
      BODY_CAP
    ),
    '',
    '## Context',
    '',
    `- Issue: ${issue.identifier} — ${
      issue.descriptionProvenance === 'untrusted-external'
        ? delimitUntrustedExternal(issue.title)
        : issue.title
    }`,
    `- Run: ${run.number} (${run.status}, ${run.strategy})`,
    `- Base branch: ${display(run.baseBranch)}`,
    `- Working branch: ${display(run.workingBranch)}`,
    ...bulletList(
      run.targets.map((target) => `- Target: ${target}`),
      '- Targets: —'
    ),
  ]

  if (issue.description) {
    const text = truncate(issue.description, LONG_FIELD_CAP)
    sections.push(
      '',
      issue.descriptionProvenance === 'untrusted-external'
        ? delimitUntrustedExternal(text)
        : text
    )
  }

  if (steps.length > 0) {
    sections.push(
      '',
      '## Steps',
      '',
      ...steps.map((step) => `- [${step.status}] ${step.key} — ${step.title}`)
    )
  }

  sections.push(
    '',
    '## Accepted Decisions',
    '',
    ...(decisions.length === 0
      ? ['_No accepted decisions._']
      : decisions.flatMap((decision) => [
          `### ${decision.title}`,
          '',
          truncate(decision.decisionMarkdown, LONG_FIELD_CAP),
          ...(decision.rationaleMarkdown
            ? ['', truncate(decision.rationaleMarkdown, LONG_FIELD_CAP)]
            : []),
          '',
        ]))
  )

  const scopedBriefs = focus ? [focus] : briefs
  const scopePaths = [
    ...new Set(scopedBriefs.flatMap((brief) => brief.scopePaths)),
  ]
  const forbiddenPaths = [
    ...new Set(scopedBriefs.flatMap((brief) => brief.forbiddenPaths)),
  ]
  sections.push(
    '',
    '## Scope',
    '',
    ...bulletList(scopePaths, '_No scope paths declared._'),
    '',
    '## Read',
    '',
    ...bulletList(
      scopedBriefs.flatMap((brief) => brief.scopePaths),
      '_No required reading declared._'
    ),
    '',
    '## Deliver',
    '',
    ...scopedBriefs.flatMap((brief) => [
      `### ${brief.key} — ${brief.title} [${brief.status}]`,
      '',
      truncate(brief.bodyMarkdown, BODY_CAP),
      '',
    ]),
    '## Forbidden',
    '',
    ...bulletList(forbiddenPaths, '_No forbidden paths._')
  )

  sections.push(
    '',
    '## Dependencies',
    '',
    ...(dependencies.length === 0
      ? ['_No dependencies._']
      : dependencies.map(
          (dependency) =>
            `- ${nodeLabel(dependency.fromType, dependency.fromId, steps, briefs)} depends on ${nodeLabel(dependency.toType, dependency.toId, steps, briefs)}`
        ))
  )

  sections.push(
    '',
    '## Acceptance Criteria',
    '',
    ...(criteria.length === 0
      ? ['_No acceptance criteria._']
      : criteria.map(
          (criterion) => `- [${criterion.status}] ${criterion.description}`
        ))
  )

  sections.push(
    '',
    '## Verification',
    '',
    ...(checks.length === 0
      ? ['_No verification checks recorded._']
      : checks.map(
          (check) =>
            `- [${check.status}] ${check.kind}/${check.level} ${check.name}${check.summary ? ` — ${truncate(check.summary, 200)}` : ''}`
        )),
    '',
    ...bulletList(
      developmentLinks.map(
        (link) =>
          `${link.kind}: ${link.url}${link.label ? ` (${link.label})` : ''}${link.state ? ` [${link.state}]` : ''}`
      ),
      '_No development links recorded._'
    )
  )

  const capabilities = [
    ...new Set(
      scopedBriefs
        .map((brief) => brief.recommendedCapability)
        .filter((capability): capability is string => capability !== null)
    ),
  ]
  sections.push(
    '',
    '## Report Contract',
    '',
    `- Expected report kind: ${focus?.kind ?? 'implementation'}.`,
    ...(() => {
      const contract = reportContract(focus?.kind)
      const required = contract.sections
        .filter((s) => s.use === 'required')
        .map((s) => s.heading)
      const conditional = contract.sections
        .filter((s) => s.use === 'conditional')
        .map((s) => s.heading)
      return [
        `- Report sections (required): ${required.join('; ')}.`,
        ...(conditional.length
          ? [`- Add when relevant: ${conditional.join('; ')}.`]
          : []),
        '- Use headings that fit the work; the information must be there.',
      ]
    })(),
    ...(focus?.kind === 'research'
      ? [
          '- Submit sources in artifactMetadata: { sources: [{ url, title, claim, verified: boolean }] }, with artifactType: "research-sources". Use HTTP(S) URLs and mark verification truthfully.',
          '- Include an Unverified section even when empty and a recommendation. Zero sources are accepted and labeled unsourced.',
        ]
      : []),
    '- Submit the execution report with `reportMarkdown`, `reportSummary`, and `reportResult` (completed, partial, or failed).',
    '- A completed report must reference the verification checks above and every acceptance criterion.',
    ...(capabilities.length > 0
      ? [`- Recommended capabilities: ${capabilities.join(', ')}.`]
      : []),
    `- Keep follow-up reports under ${REPORT_CAP} characters.`
  )

  return capMarkdown(sections.join('\n'))
}

export type RunHandoffInput = {
  issue: BriefMarkdownIssue
  run: BriefMarkdownRun
  steps?: readonly BriefMarkdownStep[]
  briefs?: readonly BriefMarkdownBrief[]
  decisions?: readonly BriefMarkdownDecision[]
  criteria?: readonly BriefMarkdownCriterion[]
  checks?: readonly BriefMarkdownCheck[]
  openBriefs?: readonly string[]
  failingChecks?: readonly string[]
}

export function formatRunHandoff(input: RunHandoffInput): string {
  const { issue, run } = input
  const steps = sortSteps(input.steps ?? [])
  const briefs = sortBriefs(input.briefs ?? [])
  const accepted = (input.decisions ?? []).filter(
    (decision) => decision.status === 'accepted'
  )
  const criteria = sortCriteria(input.criteria ?? [])
  const openCriteria = criteria.filter(
    (criterion) =>
      criterion.status !== 'passed' && criterion.status !== 'waived'
  )
  const failing = (input.checks ?? []).filter(
    (check) => check.status === 'pending' || check.status === 'failed'
  )

  const sections: string[] = [
    `# Handoff — ${issue.identifier} run ${run.number} (${run.status})`,
    '',
    '## Where Things Stand',
    '',
    `- Run: ${run.title} [${run.status}]`,
    `- Working branch: ${display(run.workingBranch)} (base: ${display(run.baseBranch)})`,
    `- Open acceptance criteria: ${openCriteria.length} of ${criteria.length}`,
    `- Open verification checks: ${failing.length}`,
    ...bulletList(input.openBriefs ?? [], '- Open briefs: none listed.'),
    ...bulletList(input.failingChecks ?? [], '- Failing checks: none listed.'),
    '',
    '## Steps',
    '',
    ...(steps.length === 0
      ? ['_No steps._']
      : steps.map((step) => `- [${step.status}] ${step.key} — ${step.title}`)),
    '',
    '## Briefs',
    '',
    ...(briefs.length === 0
      ? ['_No briefs._']
      : briefs.map(
          (brief) => `- [${brief.status}] ${brief.key} — ${brief.title}`
        )),
    '',
    '## Accepted Decisions',
    '',
    ...(accepted.length === 0
      ? ['_No accepted decisions._']
      : accepted.map((decision) => `- ${decision.title}`)),
    '',
    '## Next Actions',
    '',
    ...openCriteria.map(
      (criterion) => `- Drive criterion to passed: ${criterion.description}`
    ),
    ...failing.map(
      (check) => `- Clear check ${check.name} (${check.kind}/${check.level}).`
    ),
  ]

  return capMarkdown(sections.join('\n'))
}
