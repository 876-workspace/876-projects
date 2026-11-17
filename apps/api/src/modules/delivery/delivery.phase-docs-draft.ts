import { checkUnits } from '../docs/index.js'
import * as drafts from './delivery.phase-docs-draft.repository.js'
import { resolvePhase } from '../plans/index.js'
import { extractSections, findTemplate } from '@876/projects/guidance'

export const DOCS_DRAFT_MAX_REPORTS = 5
export const DOCS_DRAFT_MAX_PATHS = 30
export const DOCS_DRAFT_MAX_DECISIONS = 20
const MAX_TEXT = 400
export const DOCS_DRAFT_MAX_MARKDOWN = 16000
const WALKTHROUGH_MAX_TEXT = 4000
const WALKTHROUGH_CUT = '(cut; read the full report)'
const WALKTHROUGH_MORE = '(more reports; read them with projects_read resource execution_report)'

export type DocsDraftPageSuggestions = {
  covered: {
    path: string
    units: { unitKey: string; title: string; stale: boolean }[]
  }[]
  /** Open docs requirements for the changed paths. */
  open: {
    tier: string
    label: string
    suggestedUnitKey: string
    paths: string[]
  }[]
} | null

export type PhaseDocsDraftInput = {
  phase: { number: number; title: string; objectiveMarkdown: string }
  issues: { identifier: string; title: string }[]
  decisions: {
    title: string
    scope: 'plan' | 'phase'
    decisionMarkdown: string
  }[]
  reports: string[]
  walkthroughs: { title: string; bodyMarkdown: string }[]
  paths: string[]
  pages: DocsDraftPageSuggestions
}

function oneLine(text: string, max = MAX_TEXT): string {
  const flat = text.replace(/\s+/g, ' ').trim()
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat
}

/** Pure renderer: bounded markdown from records the server already holds. */
export function renderPhaseDocsDraft(input: PhaseDocsDraftInput): string {
  return renderDraft(input).markdown
}

function renderDraft(input: PhaseDocsDraftInput): { markdown: string; truncated: boolean } {
  const { phase } = input
  const lines = [
    `# Phase ${phase.number}: ${oneLine(phase.title, 200)}`,
    '',
    '## Objective',
    oneLine(phase.objectiveMarkdown, 2000) || 'No objective recorded.',
    '',
    '## Issues',
    ...(input.issues.length
      ? input.issues.map((i) => `- ${i.identifier} ${oneLine(i.title, 200)}`)
      : ['No linked Issues.']),
    '',
    '## Accepted decisions',
    ...(input.decisions.length
      ? input.decisions
          .slice(0, DOCS_DRAFT_MAX_DECISIONS)
          .map(
            (d) =>
              `- ${oneLine(d.title, 200)} (${d.scope}): ${oneLine(d.decisionMarkdown)}`
          )
      : ['No accepted decisions.']),
    '',
    '## Completed work',
    ...(input.reports.length
      ? input.reports
          .slice(0, DOCS_DRAFT_MAX_REPORTS)
          .map((r) => `- ${oneLine(r)}`)
      : ['No completed execution reports.']),
    '',
    '## Changed paths',
    ...(input.paths.length
      ? input.paths.slice(0, DOCS_DRAFT_MAX_PATHS).map((p) => `- ${p}`)
      : ['No changed paths recorded.']),
    '',
    '## Suggested pages to update',
  ]
  if (!input.paths.length)
    lines.push('No changed paths, so no pages to suggest.')
  else if (!input.pages)
    lines.push('No page mapping is available; review the changed paths above.')
  else {
    for (const item of input.pages.covered)
      lines.push(
        `- ${item.path}: ${item.units.map((u) => `${u.unitKey} (${oneLine(u.title, 100)}${u.stale ? ', stale' : ''})`).join(', ')}`
      )
    for (const req of input.pages.open)
      lines.push(
        `- [${req.tier}] ${oneLine(req.label, 100)} → ${req.suggestedUnitKey} (${req.paths.slice(0, 5).join(', ')})`
      )
  }
  const markdown = lines.join('\n').slice(0, DOCS_DRAFT_MAX_MARKDOWN)
  const section = findTemplate('report-implementation')!.sections.find(
    (section) => section.key === 'walkthrough'
  )!
  const walkthroughs = input.walkthroughs.flatMap((report) => {
    const text = extractSections(report.bodyMarkdown, [
      section.heading,
      ...section.synonyms,
    ]).find((section) => section.text)?.text
    if (!text) return []
    const bounded =
      text.length <= WALKTHROUGH_MAX_TEXT
        ? text
        : `${text
            .slice(0, WALKTHROUGH_MAX_TEXT - WALKTHROUGH_CUT.length - 1)
            .split('\n')
            .slice(0, -1)
            .join('\n')}\n${WALKTHROUGH_CUT}`
    return [`### ${oneLine(report.title, 200)}\n${bounded}`]
  })
  if (!walkthroughs.length) return { markdown, truncated: false }
  const parts = ['## How it works now']
  const available = DOCS_DRAFT_MAX_MARKDOWN - markdown.length - 2
  let truncated = false
  for (const walkthrough of walkthroughs) {
    if (
      [...parts, walkthrough, WALKTHROUGH_MORE].join('\n\n').length > available
    ) {
      parts.push(WALKTHROUGH_MORE)
      truncated = true
      break
    }
    parts.push(walkthrough)
  }
  const part = parts.join('\n\n')
  if (part.length > available) return { markdown, truncated: true }
  return { markdown: markdown.replace('## Changed paths', `${part}\n\n## Changed paths`), truncated }
}

export async function buildPhaseDocsDraft(
  organizationId: string,
  projectRef: string,
  planId: string,
  phaseId: string
) {
  const resolved = await resolvePhase(
    organizationId,
    projectRef,
    planId,
    phaseId
  )
  if (resolved.error) return resolved
  const { tenantId, phase } = resolved.data
  const [issues, decisions, executions] = await Promise.all([
    drafts.listIssues(
      tenantId,
      phase.issues.map((l) => l.issueId)
    ),
    drafts.listAcceptedDecisions(
      tenantId,
      { planId: phase.planId, phaseId: phase.id },
      DOCS_DRAFT_MAX_DECISIONS
    ),
    drafts.listCompletedExecutions(tenantId, phase.id, DOCS_DRAFT_MAX_REPORTS),
  ])
  const paths = await drafts.listChangedPaths(
    tenantId,
    [...new Set(executions.map((e) => e.runId))],
    DOCS_DRAFT_MAX_PATHS
  )
  let pages: DocsDraftPageSuggestions = null
  if (paths.length) {
    const check = await checkUnits(organizationId, resolved.data.projectId, {
      paths: paths.map((path) => ({ path })),
    })
    if (check.data)
      pages = {
        covered: check.data.covered.map((c) => ({
          path: c.path,
          units: c.units.map((u) => ({
            unitKey: u.unitKey,
            title: u.title,
            stale: u.stale,
          })),
        })),
        open: check.data.requirements
          .filter((r) => r.status === 'open')
          .map((r) => ({
            tier: r.tier,
            label: r.label,
            suggestedUnitKey: r.suggestedUnitKey,
            paths: r.paths,
          })),
      }
  }
  const input: PhaseDocsDraftInput = {
    phase,
    issues,
    decisions: decisions.map((d) => ({
      title: d.title,
      scope: d.phaseId ? 'phase' : 'plan',
      decisionMarkdown: d.decisionMarkdown,
    })),
    reports: executions.map((e) => e.reportSummary ?? '').filter(Boolean),
    walkthroughs: [],
    paths,
    pages,
  }
  let batch = executions
  let rendered: ReturnType<typeof renderDraft>
  while (true) {
    input.walkthroughs.push(...batch.flatMap((execution) => execution.reports.map((report) => ({
      title: execution.brief?.title ?? execution.sessionTitle ?? execution.id,
      bodyMarkdown: report.bodyMarkdown,
    }))))
    rendered = renderDraft(input)
    if (rendered.truncated || batch.length < DOCS_DRAFT_MAX_REPORTS) break
    batch = await drafts.listCompletedExecutions(tenantId, phase.id, DOCS_DRAFT_MAX_REPORTS, batch.at(-1)!.id)
  }
  return {
    data: {
      object: 'projects.phase-docs-draft' as const,
      phaseId: phase.id,
      markdown: rendered.markdown,
    },
    error: null,
  }
}
