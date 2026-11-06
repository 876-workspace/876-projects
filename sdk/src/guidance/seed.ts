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
Inspect sessions_list(root=main session id, state="all") for the session tree and execution_reports_list(executionId=session id), then execution_report_get(report=report id) for reports. Aggregate results on the main session. A requested release or orchestration report belongs there via execution_report_submit, never issue_create, issue_comment or Docs. Complete the assigned issue only when its work is complete. Docs are a normal finishing step: before closing tracked implementation, run docs_check then docs_write over the paths of code you changed, or record a no-impact reason; keep documentation in 876 unless the project allows repository docs or the user asks for them. Workers state their docs impact in the Execution Report (pages updated, or no impact plus a reason) and write docs when their brief asks or the change alters documented behaviour. Project preferences from guidance_resolve (kind preference; project scope overrides organization scope) override these defaults, for example phase naming. Mixed workflows follow these rules per unit; solo work needs no additional report.`,
  },
  {
    slug: 'projects/planning-exhibits',
    name: 'Visual Plan representation',
    summary: 'Choose representations that support the claims in a plan.',
    body: `Your planning rules decide what the plan contains and how it is organized. This guide only decides how information can be shown. Never drop, rename or reorder a required section to fit an exhibit, and never add content your rules forbid.

Harness plan mode is separate from a Projects Plan. Create a Projects Plan only when asked or when your rules say to. An interactive, visual or HTML plan means a Visual Plan unless a file is explicitly requested. Plain Markdown means no exhibits.

Choose the simplest representation that proves each claim:

| Claim | Representation |
| --- | --- |
| Prose is sufficient | Prose |
| Exact values across items | table or comparison |
| Magnitude or ranking | chart.bar |
| Change across ordered points | chart.line |
| Related headline values | metric.row |
| States and transitions | diagram.states |
| Proposed code changes | code.diff |
| Share of a whole | chart.pie |
| Steps, routing or dependencies | diagram.flow |
| Implementation surface | code.file-tree |
| Work items or issue status | work.issues |
| Work item dependencies or blocker relationships | work.dependencies |
| Pull request status, review and checks | pr.status |
| Delivery run progress, tasks and execution | run.progress |
| How authored choices change an outcome | model.scenarios |
| How a mechanism unfolds in stages | explainer.steps |
| How options compare across criteria | decision.tradeoffs |
| How actors exchange messages over time | diagram.sequence |
| How data models relate | data.schema |
| A choice | decision |
| Milestones | timeline |
| Components and relationships | architecture |
| Ordered implementation work | implementation-sequence |
| Risks or assumptions | risk or assumption |
| Acceptance or test evidence | acceptance-criteria or verification |
| What changed | change-summary or before-after |
| API example or exact code | api-sample or code |

Do not use a chart with fewer than three values or an exhibit that repeats adjacent prose. Mark invented numbers illustrative, distinguish current from proposed state, and omit empty sections instead of padding them. Exhibits are data rendered by 876.

Escalate to a sandboxed artifact only when no exhibit can show the mechanism and interaction changes understanding, with a user request or clear need. Put truth first: derive all numbers from one shared model. Stop motion offscreen and under reduced motion, support keyboard use, and provide meaningful fallback text. Capture and read desktop and 390px screenshots before finishing. Source is limited to 1 MiB; use plan_artifact_create, plan_artifact_upload and plan_artifact_publish.

Optional: use [Anatomy](https://skills.wheresryan.sh/anatomy) with its own kit only when an invented physical object helps explain the mechanism. It takes real time.

Optional recipes: an implementation plan may use milestones, flow and risks; an option comparison may show tradeoffs; a status refresh may report only newly gathered changes. These recipes never override planning rules.

If needed, become orchestrator with session_update. Read planning_capabilities_get, call plan_exhibit_describe only for chosen IDs, inspect the repository, write with dryRun: true, fix all issues, then write and give the user the page URL.

Source is Markdown with JSON in typed fences, for example:

\`\`\`exhibit chart.pie
{ "segments": [{ "label": "A", "value": 1 }, { "label": "B", "value": 2 }, { "label": "C", "value": 3 }] }
\`\`\`
`,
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
    rules: ['For Visual Plan representation, see projects/planning-exhibits.'],
  },
]

const preferences = [
  {
    slug: 'preferences/phase-naming',
    name: 'Phase naming',
    summary: 'Name plan phases "Phase 1", "Phase 2", and so on.',
    rules: [
      'Display names for phases are "Phase 1", "Phase 2", …',
      'Never use M1, A1 or similar identifiers as display names.',
    ],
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
  ...preferences.map((preference) => ({
    artifact: guidanceArtifactInputSchema.parse({
      slug: preference.slug,
      name: preference.name,
      description: preference.summary,
      kind: 'preference',
      scopeType: 'organization',
    }),
    revision: guidanceRevisionInputSchema.parse({
      bodyMarkdown: [preference.summary, ...preference.rules].join('\n\n'),
      card: { summary: preference.summary, rules: preference.rules },
      enforcement: 'recommended',
      applicability: guidanceApplicabilitySchema.parse({}),
      changeSummary: 'Publish organization default preference',
    }),
  })),
]
