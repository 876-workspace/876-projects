import {
  AGENT_INSTRUCTIONS,
  ORCHESTRATOR_INSTRUCTIONS,
} from './agent-instructions.js'
import {
  guidanceApplicabilitySchema,
  guidanceArtifactInputSchema,
  guidanceRevisionInputSchema,
} from '../types/guidance.js'

export const deliveryLifecycleContract =
  'Record verification and results before ending a session. Finish with session_end, including outcome, summary and changedPaths.'
const guides = [
  {
    slug: 'projects-core',
    name: 'Agent sessions',
    summary: 'Track implementation with agent sessions and native todos.',
    body: AGENT_INSTRUCTIONS,
  },
  {
    slug: 'projects/workflows',
    name: 'Solo and delegated delivery',
    summary:
      'Choose solo tracking or orchestration with reports attached to sessions.',
    body: `Projects supports solo, orchestration and mixed workflows across Claude Code, Codex, opencode, Cline, Gemini and custom harnesses or CLIs.
Solo: start a session for code changes or release delivery on a tracked project. Pass an issue only when the user names it. Send plan progress with session_update, verify the work, mark the assigned issue done with issue_update, and session_end. A separate report is optional unless requested.
Orchestration: use the existing session and session_update(role="orchestrator"). ${ORCHESTRATOR_INSTRUCTIONS}
Each delegated unit ends with a written Execution Report describing work performed, results, verification evidence, changed paths, limitations and handoff needs, including failures. Call execution_report_submit(execution=child session id, bodyMarkdown=report, status="final", result="completed"|"partial"|"failed") before session_end. Describe cancellation or handoff in the report and select the matching session_end outcome. Use a stable sourceRef for retries. Session ids are Execution ids; the existing report record attaches to that Execution and its Run. A session_end summary alone is not the written report.
Workers with Projects access update, report and end their assigned session themselves. When a worker is denied an issue, it calls access_request with issue, capability and reason, and continues independent work while waiting. Without access, return the complete written report plus outcome/changed-paths/summary trailer; the orchestrator saves the report against that child id and ends it. Do not share privileged credentials with another harness. Deeper delegation uses the immediate parent session id and the same process.
Inspect sessions_list(root=main session id, state="all") for the session tree and execution_reports_list(executionId=session id), then execution_report_get(report=report id) for reports. Aggregate results on the main session. A requested release or orchestration report belongs there via execution_report_submit, never issue_create, issue_comment or Docs. Complete the assigned issue only when its work is complete. Before finishing, run docs_check then docs_write once over the paths of code you changed; keep documentation in 876 unless the project allows repository docs or the user asks for them. Workers write docs only when their brief requests it. Mixed workflows follow these rules per unit; solo work needs no additional report.`,
  },
  {
    slug: 'projects/progressive-docs',
    name: 'Progressive Docs',
    summary:
      'Check source coverage with docs_check and publish documentation units with docs_write.',
    body: 'Use docs_check over changed source paths. It returns coverage, missing units and compact templates. Use docs_write to publish source-anchored documentation units. Docs describe existing software; plans belong to their planning records and Execution Reports attach to Executions and Runs, never standalone Issues.',
  },
]
const cards = [
  {
    slug: 'projects/cards/where-work-goes',
    name: 'Where work goes',
    summary: 'Put work in the right place.',
    rules: [
      'New deliverable: sub-issue of the current parent. Out-of-scope bug: separate issue and related link.',
      'Questions and decisions a person must answer: comments. Findings and verification: Execution Report. PR, branch and state: development links and Run fields. Several issues toward one result: goal.',
      'Time-boxed scheduling: cycle, when enabled. Plan progress: session_update.',
      'Blocked by other work: blocks relation. Same work: duplicate.',
    ],
  },
  {
    slug: 'projects/cards/delegation',
    name: 'Delegation',
    summary:
      'Delegate through the launcher with a Brief per worker; the orchestrator owns git and reviews the diff.',
    rules: [],
  },
  {
    slug: 'projects/cards/finish',
    name: 'Finish',
    summary: 'Submit an Execution Report before ending the session.',
    rules: [],
  },
  {
    slug: 'projects/cards/planning',
    name: 'Planning',
    summary:
      'Several issues toward one result may need a goal or a parent issue.',
    rules: [],
  },
]

export const systemGuidanceSeed = [
  ...guides.map((guide) => ({
    artifact: guidanceArtifactInputSchema.parse({
      slug: guide.slug,
      name: guide.name,
      description: guide.summary,
      kind: 'guide',
      protected: guide.slug === 'projects-core',
    }),
    revision: guidanceRevisionInputSchema.parse({
      bodyMarkdown: guide.body,
      card: { summary: guide.summary, rules: [] },
      enforcement: 'optional',
      applicability: guidanceApplicabilitySchema.parse({}),
      changeSummary:
        'Explain solo and delegated delivery across harnesses with Execution Reports attached to sessions and Runs',
    }),
  })),
  ...cards.map((card) => ({
    artifact: guidanceArtifactInputSchema.parse({
      slug: card.slug,
      name: card.name,
      description: card.summary,
      kind: 'guide',
    }),
    revision: guidanceRevisionInputSchema.parse({
      bodyMarkdown: [card.summary, ...card.rules].join('\n\n'),
      card: { summary: card.summary, rules: card.rules },
      enforcement: 'optional',
      applicability: guidanceApplicabilitySchema.parse({}),
      changeSummary: 'Publish contextual guidance card',
    }),
  })),
]
