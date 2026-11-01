import { escapeHtml, escapeMarkdownInline } from '../../richdoc/escape.js'
import { defineExhibit } from '../contracts.js'
import {
  prStatusSchema,
  runProgressSchema,
  workDependenciesSchema,
  workIssuesSchema,
} from '../schemas.js'

export const workIssues = defineExhibit({
  id: 'work.issues',
  version: 1,
  carrier: 'exhibit',
  category: 'work',
  summary: 'List work items and status by reference.',
  whenToUse: 'Show which Issues support a claim about the state of work.',
  whenNotToUse: 'Use prose for a single issue.',
  schema: workIssuesSchema,
  examples: [
    {
      issues: [
        { id: 'iss_1', label: 'Export queue' },
        { id: 'iss_2', label: 'Resumable downloads' },
      ],
    },
  ],
  upcast: (data) => data,
  toText: (d) =>
    d.issues.map((issue) => `${issue.id}: ${issue.label}`).join('\n'),
  toMarkdown: (d) =>
    d.issues
      .map(
        (issue) =>
          `- ${escapeMarkdownInline(issue.id)}: ${escapeMarkdownInline(issue.label)}`
      )
      .join('\n'),
  toStaticHtml: (d) =>
    `<ul>${d.issues.map((issue) => `<li>${escapeHtml(issue.id)}: ${escapeHtml(issue.label)}</li>`).join('')}</ul>`,
})

export const workDependencies = defineExhibit({
  id: 'work.dependencies',
  version: 1,
  carrier: 'exhibit',
  category: 'work',
  summary: 'Map dependencies between work items.',
  whenToUse: 'Show which Issue dependencies support a claim about work order.',
  whenNotToUse: 'Use prose for a single dependency.',
  schema: workDependenciesSchema,
  examples: [
    {
      issues: [
        { id: 'iss_1', label: 'Core queue' },
        { id: 'iss_2', label: 'Worker pool' },
      ],
      edges: [{ from: 'iss_1', to: 'iss_2', label: 'blocked by' }],
    },
  ],
  upcast: (data) => data,
  toText: (d) => {
    const items = 'issues' in d ? d.issues : d.nodes
    return [
      ...items.map((n) => `${n.id}: ${n.label}`),
      ...d.edges.map(
        (e) => `${e.from} → ${e.to}${e.label ? `: ${e.label}` : ''}`
      ),
    ].join('\n')
  },
  toMarkdown: (d) => {
    const items = 'issues' in d ? d.issues : d.nodes
    return [
      ...items.map(
        (n) =>
          `- ${escapeMarkdownInline(n.id)}: ${escapeMarkdownInline(n.label)}`
      ),
      ...d.edges.map(
        (e) =>
          `- ${escapeMarkdownInline(e.from)} → ${escapeMarkdownInline(e.to)}${e.label ? `: ${escapeMarkdownInline(e.label)}` : ''}`
      ),
    ].join('\n')
  },
  toStaticHtml: (d) => {
    const items = 'issues' in d ? d.issues : d.nodes
    return `<ul>${[
      ...items.map(
        (n) => `<li>${escapeHtml(n.id)}: ${escapeHtml(n.label)}</li>`
      ),
      ...d.edges.map(
        (e) =>
          `<li>${escapeHtml(e.from)} → ${escapeHtml(e.to)}${e.label ? `: ${escapeHtml(e.label)}` : ''}</li>`
      ),
    ].join('')}</ul>`
  },
})

export const prStatus = defineExhibit({
  id: 'pr.status',
  version: 1,
  carrier: 'exhibit',
  category: 'work',
  summary: 'Show pull request status, checks and reviewers.',
  whenToUse: 'Support a claim about a pull request’s review and check status.',
  whenNotToUse: 'Use prose for a pull request link.',
  schema: prStatusSchema,
  examples: [
    {
      id: 'pr_exports_1',
      label: 'PR #12: Background queue',
    },
  ],
  upcast: (data) => data,
  toText: (d) => `${d.id}: ${d.label}`,
  toMarkdown: (d) =>
    `- ${escapeMarkdownInline(d.id)}: ${escapeMarkdownInline(d.label)}`,
  toStaticHtml: (d) => `<p>${escapeHtml(d.id)}: ${escapeHtml(d.label)}</p>`,
})

export const runProgress = defineExhibit({
  id: 'run.progress',
  version: 1,
  carrier: 'exhibit',
  category: 'work',
  summary: 'Show run status, task progress and execution.',
  whenToUse: 'Support a claim about Run progress, tasks and current Execution.',
  whenNotToUse: 'Use prose for a run reference.',
  schema: runProgressSchema,
  examples: [
    {
      id: 'run_export_worker',
      label: 'Worker implementation run',
    },
  ],
  upcast: (data) => data,
  toText: (d) => `${d.id}: ${d.label}`,
  toMarkdown: (d) =>
    `- ${escapeMarkdownInline(d.id)}: ${escapeMarkdownInline(d.label)}`,
  toStaticHtml: (d) => `<p>${escapeHtml(d.id)}: ${escapeHtml(d.label)}</p>`,
})
