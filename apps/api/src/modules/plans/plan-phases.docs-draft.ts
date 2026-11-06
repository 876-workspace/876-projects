import { checkUnits } from '../docs/index.js'
import * as drafts from './plan-phases.docs-draft.repository.js'
import { resolvePhase } from './plan-phases.service.js'

export const DOCS_DRAFT_MAX_REPORTS = 5
export const DOCS_DRAFT_MAX_PATHS = 30
export const DOCS_DRAFT_MAX_DECISIONS = 20
const MAX_TEXT = 400

export type DocsDraftPageSuggestions = {
  covered: {
    path: string
    units: { unitKey: string; title: string; stale: boolean }[]
  }[]
  missing: string[]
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
  paths: string[]
  pages: DocsDraftPageSuggestions
}

function oneLine(text: string, max = MAX_TEXT): string {
  const flat = text.replace(/\s+/g, ' ').trim()
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat
}

/** Pure renderer: bounded markdown from records the server already holds. */
export function renderPhaseDocsDraft(input: PhaseDocsDraftInput): string {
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
    for (const path of input.pages.missing)
      lines.push(`- ${path}: no page covers this path; consider a new one.`)
  }
  return lines.join('\n')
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
        missing: check.data.missing.map((m) => m.path),
      }
  }
  const markdown = renderPhaseDocsDraft({
    phase,
    issues,
    decisions: decisions.map((d) => ({
      title: d.title,
      scope: d.phaseId ? 'phase' : 'plan',
      decisionMarkdown: d.decisionMarkdown,
    })),
    reports: executions.map((e) => e.reportSummary ?? '').filter(Boolean),
    paths,
    pages,
  })
  return {
    data: {
      object: 'projects.phase-docs-draft' as const,
      phaseId: phase.id,
      markdown,
    },
    error: null,
  }
}
