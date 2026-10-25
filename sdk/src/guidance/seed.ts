import { AGENT_INSTRUCTIONS } from './agent-instructions.js'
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
    summary: 'Choose solo tracking or orchestration with reports attached to sessions.',
    body: `Projects supports solo, orchestration and mixed workflows across Claude Code, Codex, opencode, Cline, Gemini and custom harnesses or CLIs.
Solo: start a session for code changes or release delivery on a tracked project. Pass an issue only when the user names it. Send plan progress with session_update, verify the work, mark the assigned issue done with issue_update, and session_end. A separate report is optional unless requested.
Orchestration: start the main session, then pre-create each delegated unit with session_start(parent=main session id, title=assignment, plan=steps, role="worker", harness/model/reasoningEffort as reported). Children share the parent's Run and Issue; do not create an issue per worker. Pass the returned session id and workerBrief along with scope, expected result and verification criteria to the delegated agent or external CLI. Projects records the assignment; your harness launches the worker.
Each delegated unit ends with a written Execution Report describing work performed, results, verification evidence, changed paths, limitations and handoff needs, including failures. Call execution_report_submit(execution=child session id, bodyMarkdown=report, status="final", result="completed"|"partial"|"failed") before session_end. Describe cancellation or handoff in the report and select the matching session_end outcome. Use a stable sourceRef for retries. Session ids are Execution ids; the existing report record attaches to that Execution and its Run. A session_end summary alone is not the written report.
Workers with Projects access update, report and end their assigned session themselves. Without access, return the complete written report plus outcome/changed-paths/summary trailer; the orchestrator saves the report against that child id and ends it. Do not share privileged credentials with another harness. Deeper delegation uses the immediate parent session id and the same process.
Inspect sessions_list(root=main session id, state="all") for the session tree and execution_reports_list(executionId=session id), then execution_report_get(report=report id) for reports. Aggregate results on the main session. A requested release or orchestration report belongs there via execution_report_submit, never issue_create, issue_comment or Docs. Complete the assigned issue only when its work is complete. Mixed workflows follow these rules per unit; solo work needs no additional report.`,
  },
  {
    slug: 'projects/progressive-docs',
    name: 'Progressive Docs',
    summary:
      'Check source coverage with docs_check and publish documentation units with docs_write.',
    body: 'Use docs_check over changed source paths. It returns coverage, missing units and compact templates. Use docs_write to publish source-anchored documentation units. Docs describe existing software; plans belong to their planning records and Execution Reports attach to Executions and Runs, never standalone Issues.',
  },
]
export const systemGuidanceSeed = guides.map((guide) => ({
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
}))
